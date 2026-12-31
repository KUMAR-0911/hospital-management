import { rateLimit } from 'express-rate-limit'
import { Router } from 'express'
import { z } from 'zod'
import { pool } from '../config/database.js'
import { handleError } from '../middleware/error.js'
import { authenticate, authorize } from '../middleware/auth.js'
import { id, param } from '../api.js'

export const bookings = Router()
const admin = authorize('admin')
const capacity = id.max(1000)
const today = "(now() AT TIME ZONE 'Asia/Kolkata')::date"

async function addSlots(db, schedule, first, last) {
  await db.query(
    'INSERT INTO slots_book(schedule_id,slot_id) SELECT $1,generate_series($2::int,$3::int)',
    [schedule, first, last])
}

bookings.post('/schedules', authenticate, authorize('admin', 'doctor'), async (req, res) => {
  const { doctor_id, schedule_date, max_patients } = z.object({
    doctor_id: id.optional(),
    schedule_date: z.iso.date(),
    max_patients: capacity
  }).parse(req.body)

  let doctorId = doctor_id
  if (req.user.role === 'doctor') {
    if (doctor_id !== undefined && doctor_id !== req.user.id) {
      return res.status(403).json({ message: 'You can only create your own schedule' })
    }
    doctorId = req.user.id
  } else if (!doctorId) {
    return res.status(400).json({ message: 'Admins must provide doctor_id' })
  }

  // Both inserts are atomic in a single statement.
  const { rows } = await pool.query(
    `WITH created AS (
       INSERT INTO doctor_daily_schedule(doctor_id, schedule_date, max_patients)
       SELECT doctor_id, $2, $3 FROM doctors
       WHERE doctor_id=$1 AND doctor_status='active' AND $2::date>=${today}
       RETURNING schedule_id, doctor_id, schedule_date::text, max_patients, schedule_status
     ), slots AS (
       INSERT INTO slots_book(schedule_id, slot_id)
       SELECT schedule_id, generate_series(1, max_patients) FROM created
     )
     SELECT * FROM created`, [doctorId, schedule_date, max_patients])
  if (!rows.length) {
    return res.status(400).json({ message: 'Check doctor and schedule date' })
  }
  res.status(201).json(rows[0])
})

bookings.get('/schedules/doctors', authenticate, authorize('patient', 'admin'), async (req, res) => {
  const date = z.iso.date().parse(req.query.date)
  const specialization = z.string().trim().min(1).max(100).optional().parse(req.query.specialization)
  const doctorId = param.optional().parse(req.query.doctor_id)

  const { rows } = await pool.query(
    `SELECT d.doctor_id, d.name, d.specialization, s.schedule_id, s.schedule_date::text,
            s.max_patients,
            (SELECT count(*)::int FROM slots_book b
             WHERE b.schedule_id = s.schedule_id AND (b.slot_status='AVAILABLE' OR b.held_until<=statement_timestamp())) AS available_slots
     FROM doctor_daily_schedule s
     JOIN doctors d USING (doctor_id)
     WHERE s.schedule_date = $1 AND s.schedule_date >= ${today}
       AND s.schedule_status = 'open' AND d.doctor_status = 'active'
       AND ($2::int IS NULL OR d.doctor_id = $2)
       AND ($3::text IS NULL OR lower(d.specialization) = lower($3))
     ORDER BY d.name, d.doctor_id`, [date, doctorId, specialization])
  if (doctorId && !rows.length) {
    const missing = await pool.query(
      `SELECT 1 FROM doctors d
       WHERE d.doctor_id = $1 AND d.doctor_status = 'active' AND $2::date >= ${today}
         AND ($3::text IS NULL OR lower(d.specialization) = lower($3))
         AND NOT EXISTS (
           SELECT 1 FROM doctor_daily_schedule WHERE doctor_id = $1 AND schedule_date = $2
         )`, [doctorId, date, specialization])
    if (missing.rowCount) {
      return res.status(404).json({ message: 'The doctor has not uploaded the schedule yet.' })
    }
  }
  res.json(rows)
})

bookings.get('/schedules/:schedule_id/slots', authenticate, async (req, res) => {
  const scheduleId = param.parse(req.params.schedule_id)
  const { rows } = await pool.query(
    `SELECT slot_id,
       CASE WHEN held_until<=statement_timestamp() THEN 'AVAILABLE' ELSE slot_status END AS slot_status,
       CASE WHEN held_by=$2 AND held_until>statement_timestamp() THEN ${expiry} END AS held_until,
       statement_timestamp() AS server_time
     FROM slots_book JOIN doctor_daily_schedule USING(schedule_id)
     WHERE schedule_id=$1 AND schedule_status='open'
       AND schedule_date>=${today}
     ORDER BY slot_id`, [scheduleId, req.user.role==='patient' ? req.user.id : null])
  res.json(rows)
})

bookings.patch('/schedules/:id', authenticate, admin, async (req, res) => {
  const key = param.parse(req.params.id)
  const input = z.union([
    z.strictObject({ max_patients: capacity }),
    z.strictObject({ schedule_status: z.literal('cancelled') })
  ]).parse(req.body)
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const { rows } = await db.query(
      "SELECT max_patients FROM doctor_daily_schedule WHERE schedule_id=$1 AND schedule_status='open' FOR NO KEY UPDATE", [key])
    if (!rows.length) {
      await db.query('ROLLBACK')
      return res.status(404).json({ message: 'Open schedule not found' })
    }
    const size = input.max_patients
    const previous = rows[0].max_patients
    if (!size || size < previous) {
      const held = await db.query(
        `SELECT 1 FROM slots_book WHERE schedule_id=$1 AND slot_id>$2
         AND slot_status='HELD' AND held_until>clock_timestamp() LIMIT 1`, [key, size ?? 0])
      if (held.rowCount) {
        await db.query('ROLLBACK')
        return res.status(409).json({ message: 'Slots have active reservations' })
      }
    }
    if (size) {
      if (size < previous) {
        const history = await db.query(
          'SELECT 1 FROM appointments WHERE schedule_id=$1 AND slot_id>$2 LIMIT 1', [key, size])
        if (history.rowCount) {
          await db.query('ROLLBACK')
          return res.status(409).json({ message: 'Slots have appointment history' })
        }
        await db.query('DELETE FROM slots_book WHERE schedule_id=$1 AND slot_id>$2', [key, size])
      } else if (size > previous) {
        await addSlots(db, key, previous + 1, size)
      }
      if (size !== previous) {
        await db.query('UPDATE doctor_daily_schedule SET max_patients=$2 WHERE schedule_id=$1', [key, size])
      }
    } else {
      const active = await db.query(
        "SELECT 1 FROM appointments WHERE schedule_id=$1 AND appointment_status IN ('confirmed','in_progress') LIMIT 1", [key])
      if (active.rowCount) {
        await db.query('ROLLBACK')
        return res.status(409).json({ message: 'Schedule has active appointments' })
      }
      await db.query("UPDATE doctor_daily_schedule SET schedule_status='cancelled' WHERE schedule_id=$1", [key])
    }
    await db.query('COMMIT')
    res.sendStatus(204)
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    db.release()
  }
})

// Preserve PostgreSQL microseconds for exact comparisons on retries and delayed releases.
const expiry = `to_char(held_until AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`
const clearHold = "slot_status='AVAILABLE', held_by=NULL, held_until=NULL"
export function expireHolds() {
  return pool.query(`UPDATE slots_book SET ${clearHold}
    WHERE slot_status='HELD' AND held_until<=statement_timestamp()`)
}

const patient = authorize('patient')
const limit = rateLimit({
  windowMs: 60_000, limit: 30, keyGenerator: req => String(req.user.id),
  standardHeaders: true, legacyHeaders: false
})
const target = z.strictObject({ schedule_id: id, slot_id: id })
const reservation = target.extend({ held_until: z.iso.datetime({ precision: 6 }) })

bookings.delete('/holds', authenticate, patient, async (req, res) => {
  const { schedule_id, slot_id, held_until } = reservation.parse(req.body)
  const released = await pool.query(
    `UPDATE slots_book SET ${clearHold} WHERE schedule_id=$1 AND slot_id=$2
     AND slot_status='HELD' AND held_by=$3 AND held_until=$4 AND held_until>clock_timestamp()`,
    [schedule_id, slot_id, req.user.id, held_until])
  if (!released.rowCount) return res.status(409).json({ message: 'Reservation no longer available' })
  res.sendStatus(204)
})

bookings.post('/holds', authenticate, patient, limit, (req, res) => reserve(req, res, false))
bookings.post('/appointments', authenticate, patient, limit, (req, res) => reserve(req, res, true))

async function reserve(req, res, confirm) {
  const schema = confirm ? reservation.extend({ date: z.iso.date().optional() }) : target
  const { schedule_id, slot_id, date, held_until } = schema.parse(req.body)
  const args = [schedule_id, slot_id, req.user.id]
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const result = await db.query(
      `SELECT doctor_id, schedule_status, doctor_status, schedule_date >= ${today} AS bookable_date,
              ($2::date IS NULL OR schedule_date = $2) AS date_matches
       FROM doctor_daily_schedule JOIN doctors USING (doctor_id)
       WHERE schedule_id = $1 FOR SHARE`, [schedule_id, date])
    const schedule = result.rows[0]
    if (!schedule) {
      await db.query('ROLLBACK')
      return res.status(404).json({ message: 'The doctor has not uploaded the schedule yet.' })
    }
    if (schedule.schedule_status !== 'open' || schedule.doctor_status !== 'active' ||
        !schedule.bookable_date || !schedule.date_matches) {
      await db.query('ROLLBACK')
      return res.status(409).json({ message: 'Schedule unavailable' })
    }
    if (!confirm) {
      // Roll back the switch if the destination is unavailable.
      await db.query(`UPDATE slots_book SET ${clearHold}
        WHERE (schedule_id,slot_id)<>($1,$2) AND slot_status='HELD' AND held_by=$3`, args)
    }
    const resultSlot = confirm
      ? await db.query(
          `WITH claimed AS (
             UPDATE slots_book SET slot_status='BOOKED', held_by=NULL, held_until=NULL
             WHERE schedule_id=$1 AND slot_id=$2 AND slot_status='HELD'
               AND held_by=$3 AND held_until=$4 AND held_until>clock_timestamp()
             RETURNING schedule_id,slot_id
           )
           INSERT INTO appointments(schedule_id,slot_id,patient_id)
           SELECT schedule_id,slot_id,$3 FROM claimed RETURNING *`, [...args, held_until])
      : await db.query(
          `UPDATE slots_book SET slot_status='HELD', held_by=$3,
             held_until=CASE WHEN held_by=$3 AND held_until>clock_timestamp()
               THEN held_until ELSE clock_timestamp()+interval '5 minutes' END
           WHERE schedule_id=$1 AND slot_id=$2
             AND (slot_status='AVAILABLE' OR held_by=$3 OR held_until<=clock_timestamp())
           RETURNING schedule_id,slot_id,${expiry} AS held_until,clock_timestamp() AS server_time`, args)
    if (!resultSlot.rowCount) {
      await db.query('ROLLBACK')
      return res.status(409).json({ message: 'Slot unavailable or reservation expired' })
    }
    await db.query('COMMIT')
    res.status(confirm ? 201 : 200).json(resultSlot.rows[0])
  } catch (error) {
    await db.query('ROLLBACK')
    if (error.code === '40P01') return res.status(409).json({ message: 'Concurrent change. Please retry.' })
    throw error
  } finally {
    db.release()
  }
}

bookings.get('/appointments', authenticate, authorize('patient','doctor'), async (req, res) => {
  const queue = req.user.role === 'patient' ? `,
    CASE WHEN a.appointment_status='confirmed' AND s.schedule_date=${today} THEN
      (SELECT min(q.slot_id) FROM appointments q WHERE q.schedule_id=a.schedule_id
       AND q.appointment_status='in_progress') END AS current_slot,
    CASE WHEN a.appointment_status='confirmed' AND s.schedule_date=${today} THEN
      (SELECT count(*)::int FROM appointments q WHERE q.schedule_id=a.schedule_id
       AND q.slot_id<a.slot_id AND q.appointment_status='confirmed') END AS earlier_waiting` : ''
  const owner = req.user.role === 'doctor' ? 's.doctor_id' : 'a.patient_id'
  const { rows } = await pool.query(
    `SELECT a.*, s.doctor_id, s.schedule_date::text, c.consultation_id${queue}
     FROM appointments a
     JOIN doctor_daily_schedule s USING (schedule_id)
     LEFT JOIN consultations c USING (appointment_id)
     WHERE ${owner}=$1
     ORDER BY s.schedule_date, a.slot_id, a.appointment_id`, [req.user.id])
  res.json(rows)
})

bookings.patch('/appointments/:id/cancel', authenticate, authorize('patient'), async (req, res) => {
  const key = param.parse(req.params.id)
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const { rows } = await db.query(
      `UPDATE appointments a SET appointment_status='cancelled',cancelled_at=now()
       FROM doctor_daily_schedule s
       WHERE a.schedule_id=s.schedule_id AND s.schedule_date>=${today}
         AND a.appointment_id=$1 AND a.patient_id=$2 AND a.appointment_status='confirmed'
       RETURNING a.schedule_id,a.slot_id,s.doctor_id`, [key, req.user.id])
    if (!rows.length) {
      await db.query('ROLLBACK')
      return res.status(409).json({ message: 'Appointment cannot be cancelled' })
    }
    const released = await db.query(
      "UPDATE slots_book SET slot_status='AVAILABLE' WHERE schedule_id=$1 AND slot_id=$2 AND slot_status='BOOKED'",
      [rows[0].schedule_id, rows[0].slot_id])
    if (!released.rowCount) {
      await db.query('ROLLBACK')
      return res.status(409).json({ message: 'Slot is not booked' })
    }
    await db.query('COMMIT')
    res.sendStatus(204)
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    db.release()
  }
})

bookings.use(handleError)
