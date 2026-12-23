import jwt from 'jsonwebtoken'
import { timedMiddleware, timedSync } from './logger.js'
import { pool } from '../config/database.js'

export const authenticate = timedMiddleware('Check credentials and account status', async (req, res, next) => {

    const header = req.headers.authorization

    if (!header || !header.startsWith('Bearer ')) {
        return res.status(401).json({
            message: 'Please log in'
        })
    }

    const token = header.split(' ')[1]

    let user

    try {
        user = timedSync('Verify JWT signature and expiry', () => jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ['HS256']
        }))
    } catch (error) {
        return res.status(401).json({
            message: 'Invalid or expired token'
        })
    }

    let query

    if (user.role === 'patient') {
        query = `SELECT patient_id FROM patients
                 WHERE patient_id = $1
                 AND patient_status = 'active'`

    } else if (user.role === 'doctor') {
        query = `SELECT doctor_id FROM doctors
                 WHERE doctor_id = $1
                 AND doctor_status = 'active'`

    } else if (user.role === 'admin') {
        query = `SELECT admin_id FROM admins
                 WHERE admin_id = $1
                 AND admin_status = 'active'`

    } else {
        return res.status(403).json({
            message: 'Invalid role'
        })
    }

    if (!Number.isInteger(user.id) || user.id <= 0 ||
        user.id > 2147483647) {
        return res.status(401).json({
            message: 'Invalid user ID'
        })
    }

    try {
        const result = await pool.query(query, [user.id])

        if (result.rowCount === 0) {
            return res.status(403).json({
                message: 'Inactive account'
            })
        }

        req.user = {
            id: user.id,
            role: user.role
        }

        next()

    } catch (error) {
        console.error(error)

        return res.status(500).json({
            message: 'Internal server error'
        })
    }
})


export function authorize(...allowedRoles) {

    return timedMiddleware('Check role permissions', (req, res, next) => {

        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                message: 'Access denied'
            })
        }

        next()
    })
}
