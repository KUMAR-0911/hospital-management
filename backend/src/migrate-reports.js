import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { pool } from './config/database.js'
import { reportBytes, stagePdf, withReportTransaction } from './reports.js'

async function digest(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

try {
  const { rows } = await pool.query(
    'SELECT report_id, file_path FROM medical_reports WHERE octet_length(content) = 0'
  )
  let verified = 0
  for (const { report_id: id, file_path: key } of rows) {
    if (!/^[a-f0-9]{32}$/.test(key)) throw Error('Unexpected legacy report key')
    const path = join(import.meta.dirname, '../uploads/reports', key)
    const expected = await digest(path)
    await withReportTransaction(async getDb => {
      const size = await stagePdf(getDb, createReadStream(path))
      const db = await getDb()
      const result = await db.query(
        'UPDATE medical_reports SET content = ' + reportBytes +
        " WHERE report_id = $1 AND file_path = $2 AND octet_length(content) = 0 RETURNING encode(sha256(content), 'hex') AS hash, octet_length(content) AS size",
        [id, key]
      )
      if (result.rows[0]?.hash !== expected || result.rows[0].size !== size) {
        throw Error('Migration verification failed')
      }
    })
    const check = await pool.query(
      "SELECT encode(sha256(content), 'hex') AS hash FROM medical_reports WHERE report_id = $1",
      [id]
    )
    if (check.rows[0]?.hash !== expected) throw Error('Committed report verification failed')
    verified++
  }
  console.log('Reports migrated and verified:', verified)
} finally {
  await pool.end()
}
