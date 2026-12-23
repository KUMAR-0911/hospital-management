import 'dotenv/config'
import cluster from 'node:cluster'
import { setupPrimary } from '@socket.io/cluster-adapter'
import { ClusterMemoryStorePrimary } from '@express-rate-limit/cluster-memory-store'
import { createServer } from 'node:http'

const port = process.env.PORT || 5000
const secret = process.env.JWT_SECRET

if (!process.env.DATABASE_URL) {
  throw new Error('Set DATABASE_URL in backend/.env')
}

if (!secret || secret.trim().length < 32) {
  throw new Error('JWT_SECRET must contain at least 32 characters')
}

if (cluster.isPrimary) {
  cluster.schedulingPolicy = cluster.SCHED_RR
  cluster.setupPrimary({ serialization: 'advanced' })
  setupPrimary()
  new ClusterMemoryStorePrimary().init()

  let stopping = false
  function shutdown() {
    if (stopping) return
    stopping = true
    for (const worker of Object.values(cluster.workers)) {
      if (worker.isConnected()) worker.send('shutdown')
    }
    setTimeout(() => {
      for (const worker of Object.values(cluster.workers)) worker.kill('SIGKILL')
    }, 15000).unref()
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
  cluster.on('exit', (worker, code, signal) => {
    if (stopping) {
      if (!Object.keys(cluster.workers).length) process.exit(0)
      return
    }
    console.error('Worker exited', worker.process.pid, code, signal)
    setTimeout(() => {
      if (!stopping) cluster.fork()
    }, 1000)
  })
  for (let i = 0; i < 2; i++) cluster.fork()
} else {
  const { startTelemetry, stopTelemetry } = await import('./telemetry.js')
  await startTelemetry()
  const { app } = await import('./app.js')
  const { attachRealtime } = await import('./realtime.js')
  const { pool } = await import('./config/database.js')
  const server = createServer(app)
  attachRealtime(server, app)
  server.listen(port, () => {
    console.log('Server running on port', server.address().port, 'worker', process.pid)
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
  process.on('message', message => {
    if (message === 'shutdown') close()
  })
  process.on('SIGTERM', close)
  process.on('SIGINT', close)
}
