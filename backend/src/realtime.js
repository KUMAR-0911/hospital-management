import cluster from 'node:cluster'
import { createAdapter } from '@socket.io/cluster-adapter'
import { Server } from 'socket.io'
import { allowOrigin } from './config/origins.js'
import jwt from 'jsonwebtoken'
import { pool } from './config/database.js'

const active = {
  patient: "SELECT 1 FROM patients WHERE patient_id=$1 AND patient_status='active'",
  doctor: "SELECT 1 FROM doctors WHERE doctor_id=$1 AND doctor_status='active'"
}

export function attachRealtime(server, app) {
  const io = new Server(server, {
    transports: ['websocket'],
    serveClient: false,
    allowRequest: (req, done) => done(null, allowOrigin(req.headers.origin))
  })
  if (cluster.isWorker) io.adapter(createAdapter())
  app.locals.io = io
  io.use(async (socket, next) => {
    try {
      const { role, id, exp } = jwt.verify(socket.handshake.auth.token, process.env.JWT_SECRET, {
        algorithms: ['HS256']
      })
      if (!Object.hasOwn(active, role) || !Number.isInteger(id) || !Number.isInteger(exp)) {
        return next(new Error('Unauthorized'))
      }
      const result = await pool.query(active[role], [id])
      if (!result.rowCount) return next(new Error('Unauthorized'))
      socket.data = { room: role + ':' + id, expires: exp * 1000 }
      next()
    } catch {
      next(new Error('Connection unavailable'))
    }
  })
  io.on('connection', socket => {
    socket.join(socket.data.room)
    const timer = setTimeout(() => socket.disconnect(true), socket.data.expires - Date.now())
    socket.once('disconnect', () => clearTimeout(timer))
  })
}

// Only invalidate the affected views. REST still authorizes every read.
export async function queueChanged(req, scheduleId, doctorId, patientId) {
  const io = req.app.locals.io
  if (!io) return
  io.to(['doctor:' + doctorId, 'patient:' + patientId]).emit('changed', 'visits')
  try {
    const { rows } = await pool.query(
      "SELECT DISTINCT patient_id FROM appointments WHERE schedule_id=$1 AND appointment_status='confirmed'",
      [scheduleId]
    )
    if (rows.length) {
      io.to(rows.map(row => 'patient:' + row.patient_id)).emit('changed', 'queue:' + scheduleId)
    }
  } catch (error) {
    console.error('Queue notification failed', error.code)
  }
}

export function recordChanged(req, patientId, consultationId) {
  req.app.locals.io?.to('patient:' + patientId).emit('changed', 'record:' + consultationId)
}
