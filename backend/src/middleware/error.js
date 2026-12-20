import { ZodError } from 'zod'

export function handleError(error, req, res, next) {
  if (res.headersSent) {
    return next(error)
  }

  if (error instanceof ZodError) {
    return res.status(400).json({ errors: error.issues })
  }

  // PostgreSQL reports a duplicate unique value with code 23505.
  if (error.code === '23505') {
    return res.status(409).json({ message: 'Already exists' })
  }

  if (error.status === 413) {
    return res.status(413).json({ message: 'Body too large' })
  }

  if (error.status === 400) {
    return res.status(400).json({ message: 'Invalid request' })
  }

  res.status(500).json({ message: 'Server error' })
}
