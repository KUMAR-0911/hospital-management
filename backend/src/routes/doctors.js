import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { pool } from '../config/database.js'
import { account, field } from '../api.js'
import { handleError } from '../middleware/error.js'
import { authenticate, authorize } from '../middleware/auth.js'

export const doctors = Router()

doctors.post('/doctors', authenticate, authorize('admin'), async (req, res) => {
  const input = account.extend({ specialization: field.max(100) }).parse(req.body)
  const hash = await bcrypt.hash(input.password, 12)
  const { rows } = await pool.query(
    `INSERT INTO doctors(name,email,password_hash,specialization) VALUES($1,$2,$3,$4)
     RETURNING doctor_id,name,email,specialization`, [input.name, input.email, hash, input.specialization])
  res.status(201).json(rows[0])
})

doctors.get('/doctors', async (req, res) => {
  const { rows } = await pool.query(
    "SELECT doctor_id,name,specialization FROM doctors WHERE doctor_status='active' ORDER BY name")
  res.json(rows)
})

doctors.use(handleError)
