import { Router } from 'express'
import multer from 'multer'
import { authenticate, authorize } from '../middleware/auth.js'
import {
  startConsultation,
  getConsultation,
  completeConsultation,
  addPrescription,
  reportDirectory,
  uploadReport,
  downloadReport
} from '../controllers/consultation.controller.js'

export const consultations = Router()

const upload = multer({
  storage: multer.diskStorage({ destination: reportDirectory }),
  fileFilter(req, file, done) {
    done(null, file.mimetype === 'application/pdf')
  },
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 }
})

function receiveReport(req, res, next) {
  upload.single('file')(req, res, error => {
    if (error?.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'PDF must be 5 MiB or smaller' })
    }
    if (error) {
      return res.status(400).json({ message: 'Send one PDF in the file field' })
    }
    next()
  })
}

consultations.post('/appointments/:id/consultations',
  authenticate, authorize('doctor'), startConsultation)

consultations.get('/consultations/:id',
  authenticate, authorize('doctor', 'patient'), getConsultation)

consultations.patch('/consultations/:id/complete',
  authenticate, authorize('doctor'), completeConsultation)

consultations.post('/consultations/:id/prescriptions',
  authenticate, authorize('doctor'), addPrescription)

consultations.post('/consultations/:id/reports',
  authenticate, authorize('doctor'), receiveReport, uploadReport)

consultations.get('/consultations/:id/reports/:report',
  authenticate, authorize('doctor', 'patient'), downloadReport)
