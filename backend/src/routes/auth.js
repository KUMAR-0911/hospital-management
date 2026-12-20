import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { register, login } from '../controllers/auth.controller.js'

export const auth = Router()
const limit = rateLimit({ windowMs: 60000, limit: 15 })

auth.post('/auth/register', limit, register)
auth.post('/auth/login', limit, login)
