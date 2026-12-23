import bcrypt from 'bcrypt'
import { timed, timedSync } from '../middleware/logger.js'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { pool } from '../config/database.js'
import { account, roles } from '../api.js'

const registerSchema = account.strict()
const loginSchema = z.object({
  email: account.shape.email,
  password: account.shape.password,
  role: roles
})

export async function register(req, res) {
  try {
    const { name, email, password } = timedSync('Validate registration fields', () => registerSchema.parse(req.body))

    const passwordHash = await timed('Hash new password with bcrypt', () => bcrypt.hash(password, 12))
    const result = await pool.query(
      `INSERT INTO patients (name, email, password_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING
       RETURNING patient_id, name, email`,
      [name, email, passwordHash]
    )

    if (!result.rowCount) {
      return res.status(409).json({ message: 'Email already registered' })
    }
    return res.status(201).json(result.rows[0])
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ errors: error.issues })
    }

    return res.status(500).json({ message: 'Server error' })
  }
}

export async function login(req, res) {
  try {
    const { email, password, role } = timedSync('Validate login fields', () => loginSchema.parse(req.body))

    let sql
    if (role === 'patient') {
      sql = `SELECT patient_id AS id, name, password_hash FROM patients
             WHERE email = $1 AND patient_status = 'active'`
    } else if (role === 'doctor') {
      sql = `SELECT doctor_id AS id, name, password_hash FROM doctors
             WHERE email = $1 AND doctor_status = 'active'`
    } else {
      sql = `SELECT admin_id AS id, password_hash FROM admins
             WHERE email = $1 AND admin_status = 'active'`
    }

    const result = await pool.query(sql, [email])
    const user = result.rows[0]

    if (!user) {
      return res.status(401).json({ message: 'Invalid login' })
    }

    const passwordMatches = await timed('Verify password against stored hash', () => bcrypt.compare(password, user.password_hash))
    if (!passwordMatches) {
      return res.status(401).json({ message: 'Invalid login' })
    }

    const token = timedSync('Generate and sign JWT access token', () => jwt.sign(
      { id: user.id, role },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    ))

    return res.status(200).json({ token, id: user.id, role, name: user.name })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ errors: error.issues })
    }

    return res.status(500).json({ message: 'Server error' })
  }
}
