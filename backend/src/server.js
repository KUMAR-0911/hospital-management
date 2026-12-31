import 'dotenv/config'
import { createServer } from 'node:http'

const port = process.env.PORT || 5000
const secret = process.env.JWT_SECRET

if (!process.env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL in backend/.env')
}

if (!secret || secret.trim().length < 32) {
  throw new Error('JWT_SECRET must contain at least 32 characters')
}

const { startTelemetry, stopTelemetry } = await import('./telemetry.js')
await startTelemetry()
const { app } = await import('./app.js')
const { attachRealtime } = await import('./realtime.js')
const { pool } = await import('./config/database.js')
const server = createServer(app)
attachRealtime(server, app)
server.listen(port, () => {
  console.log('Server running on port', server.address().port)
})
let closing = false
async function close() {
  if (closing) return
  closing = true
  await app.locals.io.close()
  await pool.end()
  await stopTelemetry()
  process.exit(0)
}
process.on('SIGTERM', close)
process.on('SIGINT', close)
