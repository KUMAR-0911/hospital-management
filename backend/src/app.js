import express from 'express'
import cors from 'cors'
import { allowOrigin } from './config/origins.js'
import { requestLogger, timedMiddleware } from './middleware/logger.js'
import { auth } from './routes/auth.js'
import { doctors } from './routes/doctors.js'
import { bookings } from './routes/bookings.js'
import { consultations } from './routes/consultation.routes.js'

export const app = express()

app.use(requestLogger)
app.use((req, res, next) => {
  res.vary('Origin')
  if (!allowOrigin(req.headers.origin)) return res.sendStatus(403)
  next()
})
app.use(timedMiddleware('Apply CORS headers', cors({ origin: true })))
app.use(timedMiddleware('Read and parse JSON request body', express.json()))

app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

app.use('/api/v1', auth)
app.use('/api/v1', doctors)
app.use('/api/v1', bookings)
app.use('/api/v1', consultations)
