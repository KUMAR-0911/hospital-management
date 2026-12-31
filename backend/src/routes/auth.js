import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { timedMiddleware } from '../middleware/logger.js'
import { register, login } from '../controllers/auth.controller.js'

export const auth = Router()
const limit = timedMiddleware('Check existing request limit', rateLimit({
  windowMs: 60000,
  limit: 15
}))

auth.post('/auth/register', limit, register)
auth.post('/auth/login', limit, login)
