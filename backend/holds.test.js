import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import jwt from 'jsonwebtoken'
import { Client } from 'pg'

test('reservation lifecycle across processes', { timeout: 90000 }, async t => {
  const url = new URL(process.env.TEST_DATABASE_URL)
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname))
  const schema = 'holds_' + randomBytes(8).toString('hex')
  const db = new Client({ connectionString: url.href })
  await db.connect()
  const secret = randomBytes(32).toString('hex')
  const children = new Set()
  t.after(async () => {
    for (const child of children) child.kill()
    await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
    await db.end()
  })
  await db.query('CREATE SCHEMA ' + schema + '; SET search_path TO ' + schema)
  await db.query(await readFile('schema.sql', 'utf8'))
  await db.query(`
    INSERT INTO patients(name,email,password_hash) VALUES ('A','a','x'),('B','b','x');
    INSERT INTO doctors(name,email,password_hash,specialization) VALUES ('D','d','x','test');
    INSERT INTO doctor_daily_schedule(doctor_id,schedule_date,max_patients)
      VALUES (1,(now() AT TIME ZONE 'Asia/Kolkata')::date,5);
    INSERT INTO slots_book(schedule_id,slot_id) SELECT 1,generate_series(1,5)`)
  url.searchParams.set('options', '-c search_path=' + schema)
  async function start() {
    const child = spawn(process.execPath, ['src/server.js'], {
      windowsHide: true, stdio: ['ignore','pipe','inherit'],
      env: { ...process.env, DATABASE_URL: url.href, JWT_SECRET: secret, PORT: '0',
        NODE_ENV: 'test', APPLICATIONINSIGHTS_CONNECTION_STRING: '' }
    })
    children.add(child)
    return new Promise((resolve, reject) => {
      child.once('exit', () => reject(Error('Server exited')))
      child.stdout.on('data', chunk => {
        const port = String(chunk).match(/running on port (\d+)/)?.[1]
        if (port) resolve({ port, child })
      })
    })
  }
  let [a,b] = await Promise.all([start(),start()])
  async function call(server, id, path, method, body, role = 'patient') {
    const token = jwt.sign({ id, role }, secret, { expiresIn: '5m' })
    const response = await fetch('http://127.0.0.1:' + server.port + '/api/v1/' + path, {
      method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    return { status: response.status, data: await response.json().catch(() => null) }
  }
  const hold = (server,id,slot_id) => call(server,id,'holds','POST',{schedule_id:1,slot_id})
  const key = ({slot_id,held_until}) => ({schedule_id:1,slot_id,held_until})
  const release = (id,h) => call(b,id,'holds','DELETE',key(h))
  const confirm = (server,id,h) => call(server,id,'appointments','POST',key(h))
  const slots = async id => (await call(b,id,'schedules/1/slots','GET')).data
  const race = await Promise.all([hold(a,1,1), hold(b,2,1)])
  assert.deepEqual(race.map(r => r.status).sort(),[200,409])
  const owner = race[0].status === 200 ? 1 : 2
  const other = 3-owner
  const h = race[owner-1].data
  assert.equal((await slots(other))[0].held_until,null)
  assert.equal((await hold(b,owner,1)).data.held_until,h.held_until)
  assert.equal((await release(other,h)).status,409)
  assert.equal((await confirm(a,other,h)).status,409)
  assert.equal((await release(owner,h)).status,204)
  const next = (await hold(a,owner,1)).data
  assert.equal((await release(owner,h)).status,409)
  assert.equal((await slots(owner))[0].held_until,next.held_until)
  await Promise.all([hold(a,owner,2),hold(b,owner,3)])
  assert.equal((await slots(owner)).filter(s => s.held_until).length,1)
  const switched = (await hold(a,owner,4)).data
  assert.equal((await slots(owner))[0].slot_status,'AVAILABLE')
  await hold(b,other,5)
  assert.equal((await hold(a,owner,5)).status,409)
  const exited = once(a.child,'exit')
  a.child.kill()
  await exited
  children.delete(a.child)
  a = await start()
  assert.equal((await slots(owner))[3].held_until,switched.held_until)
  await db.query("UPDATE slots_book SET held_until=now()-interval '1 second' WHERE slot_id=4")
  assert.equal((await slots(owner))[3].slot_status,'AVAILABLE')
  const expired = await db.query(`SELECT to_char(held_until AT TIME ZONE 'UTC',
    'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS stamp FROM slots_book WHERE slot_id=4`)
  assert.equal((await confirm(a,owner,{...switched,held_until:expired.rows[0].stamp})).status,409)
  const fresh = (await hold(b,other,4)).data
  assert.ok(fresh.held_until)
  await db.query('ALTER TABLE appointments ADD CONSTRAINT reject_test CHECK(slot_id<>4)')
  assert.equal((await confirm(a,other,fresh)).status,500)
  assert.equal((await slots(other))[3].held_until,fresh.held_until)
  await db.query('ALTER TABLE appointments DROP CONSTRAINT reject_test')
  await hold(a,owner,2)
  await db.query("UPDATE slots_book SET held_until=now()-interval '1 second' WHERE slot_id=2")
  process.env.DATABASE_URL = url.href
  const { expireHolds } = await import('./src/routes/bookings.js')
  const { pool } = await import('./src/config/database.js')
  t.after(() => pool.end())
  const [one,two] = await Promise.all([confirm(a,other,fresh),confirm(b,other,fresh),expireHolds(),expireHolds()])
  assert.deepEqual([one.status,two.status].sort(),[201,409])
  assert.equal((await db.query("SELECT * FROM slots_book WHERE slot_status='HELD'")).rowCount,0)
  const first = await confirm(a,owner,(await hold(a,owner,1)).data)
  assert.equal(first.status,201)
  const visits = async () => (await call(b,other,'appointments','GET')).data
  assert.equal((await visits())[0].earlier_waiting,1)
  const started = await call(a,1,'appointments/'+first.data.appointment_id+'/consultations','POST',{symptoms:'test'},'doctor')
  assert.equal(started.status,201)
  assert.equal((await visits())[0].current_slot,1)
  assert.equal((await visits())[0].earlier_waiting,0)
  const completed = await call(a,1,'consultations/'+started.data.consultation_id+'/complete','PATCH',
    {diagnosis:'test',notes:'test'},'doctor')
  assert.equal(completed.status,204)
  assert.equal((await visits())[0].current_slot,null)
  assert.equal((await call(a,other,'appointments/'+(await visits())[0].appointment_id+'/cancel','PATCH')).status,204)
  assert.equal((await slots(other))[3].slot_status,'AVAILABLE')
  assert.equal((await call(a,1,'holds','POST',{schedule_id:1,slot_id:2},'doctor')).status,403)
  assert.equal((await call(a,owner,'holds','POST',{schedule_id:1,slot_id:2,patient_id:other})).status,400)
  assert.equal((await hold(a,owner,2)).status,200)
  await db.query("UPDATE slots_book SET held_until=now()-interval '1 second' WHERE slot_id=2")
  for (let i=0; i<35; i++) {
    const row = (await db.query('SELECT * FROM slots_book WHERE slot_id=2')).rows[0]
    if (row.slot_status === 'AVAILABLE') {
      assert.equal(row.held_by,null)
      assert.equal(row.held_until,null)
      return
    }
    await new Promise(resolve => setTimeout(resolve,1000))
  }
  assert.fail('Scheduled cleanup did not run')
})
