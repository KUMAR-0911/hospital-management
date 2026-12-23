import { pool } from '../config/database.js'
import { queueChanged, recordChanged } from '../realtime.js'
import { timed } from '../middleware/logger.js'
import { pipeline } from 'node:stream/promises'
import { randomUUID } from 'node:crypto'
import { receivePdf } from '../receive-pdf.js'
import { withReportTransaction, ReportError, reportBytes } from '../reports.js'

export async function startConsultation(req, res) {
  const appointmentId = Number(req.params.id)
  if (!Number.isInteger(appointmentId) || appointmentId < 1 || appointmentId > 2147483647) {
    return res.status(400).json({ message: 'Invalid appointmentId' })
  }

  const symptoms = req.body?.symptoms
  if (typeof symptoms !== 'string' || !symptoms.trim() || symptoms.trim().length > 5000) {
    return res.status(400).json({ message: 'Enter symptoms (1 to 5000 characters)' })
  }

  const doctorId = req.user.id
  let db
  try {
    db = await pool.connect()
    await db.query('BEGIN')

    // Serialize starts per doctor without blocking bookings that read the doctor.
    // Keep this separate so the next READ COMMITTED snapshot sees the previous start.
    await db.query('SELECT pg_advisory_xact_lock(17001, $1::int)', [doctorId])

    const ongoing = await db.query(
      `SELECT 1 FROM appointments a
       JOIN doctor_daily_schedule s ON s.schedule_id = a.schedule_id
       WHERE s.doctor_id = $1 AND a.appointment_status = 'in_progress' LIMIT 1`,
      [doctorId]
    )
    if (ongoing.rows.length > 0) {
      await db.query('ROLLBACK')
      return res.status(409).json({ message: 'Complete your current consultation first' })
    }

    const result = await db.query(
      `UPDATE appointments a SET appointment_status = 'in_progress'
       FROM doctor_daily_schedule s
       WHERE s.schedule_id = a.schedule_id AND a.appointment_id = $1 AND s.doctor_id = $2
         AND a.appointment_status = 'confirmed'
         AND s.schedule_date = (now() AT TIME ZONE 'Asia/Kolkata')::date
       RETURNING a.appointment_id, a.schedule_id, a.slot_id, a.patient_id`,
      [appointmentId, doctorId]
    )
    const appointment = result.rows[0]
    if (!appointment) {
      await db.query('ROLLBACK')
      return res.status(409).json({ message: 'No confirmed appointment for you today' })
    }

    await db.query(
      `UPDATE slots_book SET slot_status = 'in_progress'
       WHERE schedule_id = $1 AND slot_id = $2`,
      [appointment.schedule_id, appointment.slot_id]
    )

    const consultation = await db.query(
      'INSERT INTO consultations (appointment_id, symptoms) VALUES ($1, $2) RETURNING *',
      [appointmentId, symptoms.trim()]
    )

    await db.query('COMMIT')
    void queueChanged(req, appointment.schedule_id, doctorId, appointment.patient_id)
    return res.status(201).json(consultation.rows[0])
  } catch {
    if (db) {
      await db.query('ROLLBACK')
    }
    return res.status(500).json({ message: 'Server error' })
  } finally {
    if (db) db.release()
  }
}

export async function getConsultation(req, res) {
  const consultationId = Number(req.params.id)
  if (!Number.isInteger(consultationId) || consultationId < 1 || consultationId > 2147483647) {
    return res.status(400).json({ message: 'Invalid consultationId' })
  }

  try {
    const result = await pool.query(
      `SELECT c.*, a.schedule_id, a.slot_id, a.appointment_status,
              COALESCE((SELECT json_agg(p ORDER BY p.prescription_id)
                        FROM prescriptions p WHERE p.consultation_id=c.consultation_id), '[]') AS prescriptions,
              COALESCE((SELECT json_agg(json_build_object('report_id', r.report_id,
                                                           'uploaded_at', r.uploaded_at)
                                        ORDER BY r.report_id)
                        FROM medical_reports r WHERE r.consultation_id=c.consultation_id), '[]') AS reports
       FROM consultations c
       JOIN appointments a ON a.appointment_id = c.appointment_id
       JOIN doctor_daily_schedule s ON s.schedule_id = a.schedule_id
       WHERE c.consultation_id = $1
         AND (($2 = 'doctor' AND s.doctor_id = $3)
           OR ($2 = 'patient' AND a.patient_id = $3))`,
      [consultationId, req.user.role, req.user.id]
    )
    const consultation = result.rows[0]
    if (!consultation) {
      return res.status(404).json({ message: 'Consultation not found' })
    }

    // Preserve the timestamp format previously produced by node-postgres.
    for (const p of consultation.prescriptions) if (p.issued_at) p.issued_at = new Date(p.issued_at)
    for (const r of consultation.reports) if (r.uploaded_at) r.uploaded_at = new Date(r.uploaded_at)
    return res.json(consultation)
  } catch {
    return res.status(500).json({ message: 'Server error' })
  }
}

export async function completeConsultation(req, res) {
  const consultationId = Number(req.params.id)
  if (!Number.isInteger(consultationId) || consultationId < 1 || consultationId > 2147483647) {
    return res.status(400).json({ message: 'Invalid consultationId' })
  }

  const diagnosis = req.body?.diagnosis
  if (typeof diagnosis !== 'string' || !diagnosis.trim() || diagnosis.trim().length > 5000) {
    return res.status(400).json({ message: 'Enter diagnosis (1 to 5000 characters)' })
  }
  const notes = req.body?.notes
  if (typeof notes !== 'string' || !notes.trim() || notes.trim().length > 5000) {
    return res.status(400).json({ message: 'Enter notes (1 to 5000 characters)' })
  }

  const doctorId = req.user.id
  let db
  try {
    db = await pool.connect()
    await db.query('BEGIN')

    const result = await db.query(
      `SELECT a.appointment_id, a.appointment_status, a.schedule_id, a.slot_id, a.patient_id
       FROM consultations c
       JOIN appointments a ON a.appointment_id = c.appointment_id
       JOIN doctor_daily_schedule s ON s.schedule_id = a.schedule_id
       WHERE c.consultation_id = $1 AND s.doctor_id = $2
       FOR NO KEY UPDATE OF a`,
      [consultationId, doctorId]
    )

    const appointment = result.rows[0]
    if (!appointment) {
      await db.query('ROLLBACK')
      return res.status(404).json({ message: 'Consultation not found' })
    }
    if (appointment.appointment_status !== 'in_progress') {
      await db.query('ROLLBACK')
      return res.status(409).json({ message: 'Consultation is closed' })
    }

    await db.query(
      'UPDATE consultations SET diagnosis = $1, notes = $2 WHERE consultation_id = $3',
      [diagnosis.trim(), notes.trim(), consultationId]
    )
    await db.query(
      "UPDATE appointments SET appointment_status = 'completed' WHERE appointment_id = $1",
      [appointment.appointment_id]
    )
    await db.query(
      `UPDATE slots_book SET slot_status = 'completed'
       WHERE schedule_id = $1 AND slot_id = $2`,
      [appointment.schedule_id, appointment.slot_id]
    )

    await db.query('COMMIT')
    void queueChanged(req, appointment.schedule_id, doctorId, appointment.patient_id)
    recordChanged(req, appointment.patient_id, consultationId)
    return res.sendStatus(204)
  } catch {
    if (db) {
      await db.query('ROLLBACK')
    }
    return res.status(500).json({ message: 'Server error' })
  } finally {
    if (db) db.release()
  }
}

export async function addPrescription(req, res) {
  const consultationId = Number(req.params.id)
  if (!Number.isInteger(consultationId) || consultationId < 1 || consultationId > 2147483647) {
    return res.status(400).json({ message: 'Invalid consultationId' })
  }

  const document = req.body?.document
  if (typeof document !== 'string' || !document.trim() || document.trim().length > 5000) {
    return res.status(400).json({ message: 'Enter document (1 to 5000 characters)' })
  }

  const doctorId = req.user.id
  let db
  try {
    db = await pool.connect()
    await db.query('BEGIN')

    const result = await db.query(
      `SELECT a.appointment_id, a.appointment_status, a.schedule_id, a.slot_id, a.patient_id
       FROM consultations c
       JOIN appointments a ON a.appointment_id = c.appointment_id
       JOIN doctor_daily_schedule s ON s.schedule_id = a.schedule_id
       WHERE c.consultation_id = $1 AND s.doctor_id = $2
       FOR SHARE OF a`,
      [consultationId, doctorId]
    )

    const appointment = result.rows[0]
    if (!appointment) {
      await db.query('ROLLBACK')
      return res.status(404).json({ message: 'Consultation not found' })
    }
    if (appointment.appointment_status !== 'in_progress') {
      await db.query('ROLLBACK')
      return res.status(409).json({ message: 'Consultation is closed' })
    }

    const prescription = await db.query(
      'INSERT INTO prescriptions (consultation_id, document) VALUES ($1, $2) RETURNING *',
      [consultationId, document.trim()]
    )

    await db.query('COMMIT')
    recordChanged(req, appointment.patient_id, consultationId)
    return res.status(201).json(prescription.rows[0])
  } catch {
    if (db) {
      await db.query('ROLLBACK')
    }
    return res.status(500).json({ message: 'Server error' })
  } finally {
    if (db) db.release()
  }
}

async function checkVisit(db, consultationId, doctorId, lock) {
  const { rows } = await db.query(
    `SELECT a.appointment_status, a.patient_id
     FROM consultations c
     JOIN appointments a USING (appointment_id)
     JOIN doctor_daily_schedule s USING (schedule_id)
     WHERE c.consultation_id = $1 AND s.doctor_id = $2
     ${lock ? 'FOR SHARE OF a' : ''}`,
    [consultationId, doctorId]
  )
  if (!rows.length) throw new ReportError(404, 'Consultation not found')
  if (rows[0].appointment_status !== 'in_progress') {
    throw new ReportError(409, 'Consultation is closed')
  }
  return rows[0].patient_id
}

export async function uploadReport(req, res) {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
    return res.status(400).json({ message: 'Invalid consultationId' })
  }
  try {
    await checkVisit(pool, id, req.user.id, false)
    const { patientId, report } = await withReportTransaction(async getDb => {
      await timed('PDF upload', () => receivePdf(req, res, getDb))
      // Lock only after streaming and recheck in case the visit closed meanwhile.
      const db = await getDb()
      const patientId = await checkVisit(db, id, req.user.id, true)
      if (res.destroyed) throw new Error('Client disconnected')
      // Keep the required legacy column as an opaque identifier.
      const { rows } = await db.query(
        `INSERT INTO medical_reports (consultation_id, file_path, content)
         VALUES ($1, $2, ${reportBytes})
         RETURNING report_id`,
        [id, randomUUID()]
      )
      return { patientId, report: rows[0] }
    })
    recordChanged(req, patientId, id)
    return res.status(201).json(report)
  } catch (error) {
    if (res.destroyed) return
    if (error instanceof ReportError) {
      return res.status(error.status).json({ message: error.message })
    }
    return res.status(500).json({ message: 'Server error' })
  }
}

async function* databaseReport(reportId, size) {
  const chunkSize = 256 * 1024
  for (let position = 1; position <= size; position += chunkSize) {
    const result = await pool.query(
      'SELECT substring(content FROM $2 FOR $3) AS chunk FROM medical_reports WHERE report_id = $1',
      [reportId, position, chunkSize]
    )
    yield result.rows[0].chunk
  }
}

export async function downloadReport(req, res) {
  const consultationId = Number(req.params.id)
  if (!Number.isInteger(consultationId) || consultationId < 1 || consultationId > 2147483647) {
    return res.status(400).json({ message: 'Invalid consultationId' })
  }
  const reportId = Number(req.params.report)
  if (!Number.isInteger(reportId) || reportId < 1 || reportId > 2147483647) {
    return res.status(400).json({ message: 'Invalid reportId' })
  }

  try {
    const result = await pool.query(
      `SELECT octet_length(r.content) AS size FROM medical_reports r
       JOIN consultations c ON c.consultation_id = r.consultation_id
       JOIN appointments a ON a.appointment_id = c.appointment_id
       JOIN doctor_daily_schedule s ON s.schedule_id = a.schedule_id
       WHERE r.consultation_id = $1 AND r.report_id = $2
         AND (($3 = 'doctor' AND s.doctor_id = $4)
           OR ($3 = 'patient' AND a.patient_id = $4))`,
      [consultationId, reportId, req.user.role, req.user.id]
    )
    const report = result.rows[0]
    if (!report) {
      return res.status(404).json({ message: 'Report not found' })
    }

    if (!report.size) return res.status(404).json({ message: 'Report not found' })
    res.attachment('report.pdf')
    res.set('Content-Length', String(report.size))
    await timed('PDF streaming', () => pipeline(databaseReport(reportId, report.size), res))
  } catch {
    if (res.headersSent || res.destroyed) return
    return res.status(500).json({ message: 'Server error' })
  }
}
