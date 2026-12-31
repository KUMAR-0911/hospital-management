import test from 'node:test'
import assert from 'node:assert/strict'
import { watchQueue } from './queue.mjs'

for (const terminal of ['cancelled', 'completed']) {
  test('queue refresh until ' + terminal, async t => {
    t.mock.timers.enable({ apis: ['setInterval'] })
    const page = new EventTarget()
    const visibility = hidden => {
      page.hidden = hidden
      page.dispatchEvent(new Event('visibilitychange'))
    }
    const requests = []
    const result = {}
    const queue = watchQueue(signal => new Promise((resolve,reject) => {
      requests.push({ signal, resolve, reject })
    }), patch => Object.assign(result, patch), false, page)
    assert.equal(requests.length,1)
    await queue.refresh()
    t.mock.timers.tick(240000)
    assert.equal(requests.length,1)
    requests[0].resolve([{ appointment_status: 'confirmed', current_slot: 3 }])
    await Promise.resolve()
    const timestamp = result.updated
    assert.ok(timestamp)
    t.mock.timers.tick(239999)
    assert.equal(requests.length,1)
    t.mock.timers.tick(1)
    requests[1].reject(Error('offline'))
    await Promise.resolve()
    assert.equal(result.data[0].current_slot,3)
    assert.equal(result.updated,timestamp)
    assert.equal(result.error,'offline')
    const manual = queue.refresh()
    requests[2].resolve([{ appointment_status: 'confirmed', current_slot: 4 }])
    await manual
    assert.equal(result.error,'')
    assert.equal(result.data[0].current_slot,4)
    t.mock.timers.tick(240000)
    visibility(true)
    assert.ok(requests[3].signal.aborted)
    t.mock.timers.tick(480000)
    assert.equal(requests.length,4)
    visibility(false)
    requests[4].resolve([{ appointment_status: terminal }])
    await Promise.resolve()
    t.mock.timers.tick(480000)
    assert.equal(requests.length,5)
    queue.dispose()
  })
}
test('unmount aborts and removes listeners and timer', t => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const page = new EventTarget()
  const calls = []
  const q = watchQueue(signal => {
    calls.push(signal)
    return new Promise(() => {})
  }, assert.fail, true, page)
  q.dispose()
  assert.ok(calls[0].aborted)
  page.dispatchEvent(new Event('visibilitychange'))
  t.mock.timers.tick(480000)
  assert.equal(calls.length,1)
})
