import express from 'express'
import cors from 'cors'
import { auth } from './routes/auth.js'
import { doctors } from './routes/doctors.js'
import { bookings } from './routes/bookings.js'
import { consultations } from './routes/consultation.routes.js'

export const app = express()

app.use(cors())
app.use(express.json())

app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})

app.use('/api/v1', auth)
app.use('/api/v1', doctors)
app.use('/api/v1', bookings)
app.use('/api/v1', consultations)
