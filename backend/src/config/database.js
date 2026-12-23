import 'dotenv/config'
import { Pool } from 'pg'
import { timed, timedSync, trackCheckout } from '../middleware/logger.js'

const max = Number(process.env.PG_POOL_MAX ?? 200)
const min = Number(process.env.PG_POOL_MIN ?? Math.min(25, max))
if (!Number.isSafeInteger(max) || max < 1 || !Number.isSafeInteger(min) || min < 0 || min > max) {
  throw new Error('Pool sizes must be integers with max >= 1 and 0 <= min <= max')
}

const database = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Per worker. Two workers share the instance budget of 400 connections.
  max,
  min,
  idleTimeoutMillis: 300000,
  connectionTimeoutMillis: 3000,
  keepAlive: true
})

database.on('connect', () => {
  console.log('New database connection created')
})

database.on('remove', () => {
  console.log('Database connection removed')
})

database.on('error', error => {
  console.error('Database connection error:', error.message)
})

function queryOn(connection) {
  return (sql, ...args) => {
    const operation = /^\s*(SELECT|INSERT|UPDATE|DELETE|BEGIN|COMMIT|ROLLBACK|WITH)\b/i.exec(sql)?.[1]
    const table = /\b(?:FROM|INTO|UPDATE)\s+([a-z_]\w*)/i.exec(sql)?.[1]
    const label = ['DB', operation || 'query', table].filter(Boolean).join(' ')
    return timed(label, () => connection.query(sql, ...args))
  }
}

export const pool = {
  async query(...args) {
    const db = await pool.connect()
    let failure
    try {
      return await db.query(...args)
    } catch (error) {
      failure = error
      throw error
    } finally {
      db.release(failure)
    }
  },
  async connect() {
    const client = await timed('Wait for database connection', () => database.connect())
    const returned = trackCheckout()
    return {
      query: queryOn(client),
      release: error => timedSync('Return connection to pool', () => {
        client.release(error)
        returned()
      })
    }
  },
  end: () => database.end()
}
