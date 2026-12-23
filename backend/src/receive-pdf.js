import multer from 'multer'
import { ReportError, stagePdf } from './reports.js'

export async function receivePdf(req, res, getDb) {
  if (req.aborted || res.destroyed) throw new ReportError(400, 'Upload interrupted')
  const controller = new AbortController()
  let pending
  let storageError
  const upload = multer({
    limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0 },
    fileFilter(req, file, done) {
      done(null, file.mimetype === 'application/pdf')
    },
    storage: {
      _handleFile(req, file, done) {
        pending = stagePdf(getDb, file.stream, controller.signal).then(
          size => done(null, { size }),
          error => {
            storageError = error
            done(error)
          }
        )
      },
      _removeFile(req, file, done) {
        // Rollback removes every staged part, including malformed multipart uploads.
        done(null)
      }
    }
  }).single('file')

  const timeout = setTimeout(() => req.destroy(), 60000)
  try {
    const error = await new Promise(resolve => upload(req, res, resolve))
    if (error?.code === 'LIMIT_FILE_SIZE') {
      throw new ReportError(413, 'PDF must be 5 MiB or smaller')
    }
    if (storageError?.code && storageError.severity) throw storageError
    if (storageError instanceof ReportError) throw storageError
    if (error || !req.file) throw new ReportError(400, 'Send one PDF in the file field')
  } finally {
    clearTimeout(timeout)
    controller.abort()
    await pending
  }
}
