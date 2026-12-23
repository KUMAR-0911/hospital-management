import 'dotenv/config'

const origins = new Set()
for (const value of (process.env.CORS_ORIGIN ?? '').split(',')) {
  const origin = value.trim().replace(/\/$/, '')
  if (!origin) continue
  if (!/^https?:\/\//i.test(origin) || new URL(origin).origin !== origin) {
    throw new Error('CORS_ORIGIN must list exact HTTP or HTTPS origins without paths or wildcards')
  }
  origins.add(origin)
}

export function allowOrigin(origin) {
  // CLI and server-to-server clients may omit Origin.
  return origin === undefined || origins.has(origin)
}
