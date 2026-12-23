import { Router } from 'express'
import { authenticate, authorize } from '../middleware/auth.js'
import {
  startConsultation,
  getConsultation,
  completeConsultation,
  addPrescription,
  uploadReport,
  downloadReport
} from '../controllers/consultation.controller.js'

export const consultations = Router()

consultations.post('/appointments/:id/consultations',
  authenticate, authorize('doctor'), startConsultation)

consultations.get('/consultations/:id',
  authenticate, authorize('doctor', 'patient'), getConsultation)

consultations.patch('/consultations/:id/complete',
  authenticate, authorize('doctor'), completeConsultation)

consultations.post('/consultations/:id/prescriptions',
  authenticate, authorize('doctor'), addPrescription)

consultations.post('/consultations/:id/reports',
  authenticate, authorize('doctor'), uploadReport)

consultations.get('/consultations/:id/reports/:report',
  authenticate, authorize('doctor', 'patient'), downloadReport)
