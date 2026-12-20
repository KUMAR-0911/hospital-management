import { z } from 'zod'

export const roles = z.enum(['patient', 'doctor', 'admin'])
export const field = z.string().trim().min(1).max(5000)
export const id = z.int32().positive()
export const param = z.coerce.number().pipe(id)

export const account = z.object({
  name: field.max(100),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(10).refine(
    password => Buffer.byteLength(password) <= 72,
    'Password must be at most 72 bytes'
  )
})
