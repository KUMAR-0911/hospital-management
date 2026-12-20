import { pool } from '../config/database.js'
import { open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'

export const reportDirectory = join(import.meta.dirname, '../../uploads/reports')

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

    // Lock the doctor first so two appointments cannot start at the same time.
    await db.query('SELECT doctor_id FROM doctors WHERE doctor_id = $1 FOR UPDATE', [doctorId])

    const ongoing = await db.query(
      `SELECT a.appointment_id FROM appointments a
       JOIN doctor_daily_schedule s ON s.schedule_id = a.schedule_id
       WHERE s.doctor_id = $1 AND a.appointment_status = 'in_progress'`,
      [doctorId]
    )
    if (ongoing.rows.length > 0) {
      await db.query('ROLLBACK')
      return res.status(409).json({ message: 'Complete your current consultation first' })
    }

    const result = await db.query(
      `SELECT a.appointment_id, a.schedule_id, a.slot_id
       FROM appointments a
       JOIN doctor_daily_schedule s ON s.schedule_id = a.schedule_id
       WHERE a.appointment_id = $1 AND s.doctor_id = $2
         AND a.appointment_status = 'confirmed'
         AND s.schedule_date = (now() AT TIME ZONE 'Asia/Kolkata')::date
       FOR UPDATE OF a`,
      [appointmentId, doctorId]
    )
    const appointment = result.rows[0]
    if (!appointment) {
      await db.query('ROLLBACK')
      return res.status(409).json({ message: 'No confirmed appointment for you today' })
    }

    await db.query(
      "UPDATE appointments SET appointment_status = 'in_progress' WHERE appointment_id = $1",
      [appointment.appointment_id]
    )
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
      `SELECT c.*, a.schedule_id, a.slot_id, a.appointment_status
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

    const prescriptions = await pool.query(
      'SELECT * FROM prescriptions WHERE consultation_id = $1',
      [consultationId]
    )
    const reports = await pool.query(
      'SELECT report_id, uploaded_at FROM medical_reports WHERE consultation_id = $1',
      [consultationId]
    )

    consultation.prescriptions = prescriptions.rows
    consultation.reports = reports.rows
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
      `SELECT a.appointment_id, a.appointment_status, a.schedule_id, a.slot_id
       FROM consultations c
       JOIN appointments a ON a.appointment_id = c.appointment_id
       JOIN doctor_daily_schedule s ON s.schedule_id = a.schedule_id
       WHERE c.consultation_id = $1 AND s.doctor_id = $2
       FOR UPDATE OF a`,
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
      `SELECT a.appointment_id, a.appointment_status, a.schedule_id, a.slot_id
       FROM consultations c
       JOIN appointments a ON a.appointment_id = c.appointment_id
       JOIN doctor_daily_schedule s ON s.schedule_id = a.schedule_id
       WHERE c.consultation_id = $1 AND s.doctor_id = $2
       FOR UPDATE OF a`,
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

async function isPdf(file) {
  const handle = await open(file.path, 'r')
  try {
    const header = Buffer.alloc(5)
    const trailer = Buffer.alloc(Math.min(1024, file.size))
    await handle.read(header, 0, header.length, 0)
    await handle.read(trailer, 0, trailer.length, file.size - trailer.length)
    return header.toString() === '%PDF-' && trailer.toString('latin1').trimEnd().endsWith('%%EOF')
  } finally {
    await handle.close()
  }
}

export async function uploadReport(req, res) {
  const file = req.file
  if (!file) {
    return res.status(400).json({ message: 'A PDF file is required' })
  }

  const consultationId = Number(req.params.id)
  const doctorId = req.user.id
  let saved = false
  let db
  try {
    if (!Number.isInteger(consultationId) || consultationId < 1 || consultationId > 2147483647) {
      return res.status(400).json({ message: 'Invalid consultationId' })
    }
    if (!(await isPdf(file))) {
      return res.status(400).json({ message: 'Invalid PDF contents' })
    }
    db = await pool.connect()
    await db.query('BEGIN')

    const result = await db.query(
      `SELECT a.appointment_id, a.appointment_status, a.schedule_id, a.slot_id
       FROM consultations c
       JOIN appointments a ON a.appointment_id = c.appointment_id
       JOIN doctor_daily_schedule s ON s.schedule_id = a.schedule_id
       WHERE c.consultation_id = $1 AND s.doctor_id = $2
       FOR UPDATE OF a`,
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

    // Existing databases require non-null content. New PDFs live only on disk.
    const report = await db.query(
      `INSERT INTO medical_reports (consultation_id, file_path, content)
       VALUES ($1, $2, ''::bytea)
       RETURNING report_id`,
      [consultationId, file.filename]
    )

    await db.query('COMMIT')
    saved = true
    return res.status(201).json(report.rows[0])
  } catch {
    if (db) {
      await db.query('ROLLBACK')
    }
    return res.status(500).json({ message: 'Server error' })
  } finally {
    if (db) db.release()
    if (!saved) {
      await unlink(file.path).catch(() => console.error('Could not remove rejected report'))
    }
  }
}

// Older reports are stored in PostgreSQL. Read them in 64 KiB chunks.
async function* databaseReport(reportId, size) {
  const chunkSize = 64 * 1024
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
      `SELECT r.file_path, octet_length(r.content) AS size FROM medical_reports r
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

    if (report.size > 0) {
      res.attachment('report.pdf')
      await pipeline(databaseReport(reportId, report.size), res)
      return
    }

    // Only accept the random filenames generated by Multer.
    if (!/^[a-f0-9]{32}$/.test(report.file_path)) {
      return res.status(404).json({ message: 'Report not found' })
    }
    const file = await open(join(reportDirectory, report.file_path), 'r')
    res.attachment('report.pdf')
    await pipeline(file.createReadStream(), res)
  } catch (error) {
    if (res.headersSent || res.destroyed) return
    if (error.code === 'ENOENT') {
      return res.status(404).json({ message: 'Report not found' })
    }
    return res.status(500).json({ message: 'Server error' })
  }
}
