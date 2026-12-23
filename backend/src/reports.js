import { pool } from './config/database.js'

export class ReportError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// Assemble the final BYTEA once inside PostgreSQL instead of repeatedly
// rewriting an ever-growing row or keeping the entire PDF in Node memory.
export const reportBytes = "(SELECT string_agg(data, ''::bytea ORDER BY part) FROM pg_temp.pdf_parts)"

export async function withReportTransaction(work) {
  // The temp table needs one connection from the first write through commit.
  // Do not reserve that connection while waiting for the multipart header.
  let db
  let failed
  async function getDb() {
    if (!db) {
      db = await pool.connect()
      await db.query('BEGIN')
    }
    return db
  }
  try {
    const result = await work(getDb)
    if (db) await db.query('COMMIT')
    return result
  } catch (error) {
    try {
      if (db) await db.query('ROLLBACK')
    } catch (rollbackError) {
      failed = rollbackError
    }
    throw error
  } finally {
    db?.release(failed)
  }
}

export async function stagePdf(getDb, stream, signal) {
  let db
  const block = Buffer.allocUnsafe(256 * 1024)
  let used = 0
  let part = 0
  let size = 0
  let tail = Buffer.alloc(0)
  async function flush() {
    signal?.throwIfAborted()
    const bytes = block.subarray(0, used)
    if (!part && bytes.subarray(0, 5).toString() !== '%PDF-') {
      throw new ReportError(400, 'Invalid PDF contents')
    }
    if (!db) {
      db = await getDb()
      signal?.throwIfAborted()
      await db.query('CREATE TEMP TABLE pdf_parts (part integer, data bytea) ON COMMIT DROP')
    }
    tail = Buffer.concat([tail, bytes.subarray(-1024)]).subarray(-1024)
    await db.query('INSERT INTO pg_temp.pdf_parts VALUES ($1, $2)', [part++, bytes])
    used = 0
  }
  for await (const chunk of stream) {
    signal?.throwIfAborted()
    size += chunk.length
    if (size > 5 * 1024 * 1024) throw new ReportError(413, 'PDF must be 5 MiB or smaller')
    for (let offset = 0; offset < chunk.length;) {
      const count = chunk.copy(block, used, offset)
      used += count
      offset += count
      if (used === block.length) await flush()
    }
  }
  if (used) await flush()
  if (!tail.toString('latin1').trimEnd().endsWith('%%EOF')) {
    throw new ReportError(400, 'Invalid PDF contents')
  }
  return size
}
