export function apiBase() {
  const runtime = typeof document !== 'undefined' && document.documentElement.dataset.apiUrl
  const url = runtime || process.env.NEXT_PUBLIC_API_URL
  if (!url) throw new Error('Set NEXT_PUBLIC_API_URL to the deployed API URL ending in /api/v1.')
  return url.replace(/\/$/, '')
}
export function services(session, expire) {
  async function request(
    path,
    method = 'GET',
    body,
    pdf = false,
    signal = undefined,
  ) {
    const headers = new Headers()
    if (session) headers.set('Authorization', 'Bearer ' + session.token)
    if (body && !(body instanceof FormData))
      headers.set('Content-Type', 'application/json')
    const result = await fetch(apiBase() + path, {
      method,
      headers,
      cache: 'no-store',
      body: body instanceof FormData ? body : JSON.stringify(body),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(60000)])
        : AbortSignal.timeout(60000),
    }).catch(() => {
      throw Error(
        'Could not reach the hospital. Check your connection and refresh before retrying.',
      )
    })
    if (!result.ok) {
      if (result.status === 401 && session) expire?.()
      const data = await result.json().catch(() => null)
      throw Error(
        result.status === 429
          ? 'Too many attempts. Please wait a minute.'
          : data?.message ||
              data?.errors?.[0]?.message ||
              'Request failed (' + result.status + '). Please try again.',
      )
    }
    if (result.status === 204) return undefined
    return pdf ? result.blob() : result.json()
  }
  const get = (path, signal) => request(path, 'GET', undefined, false, signal)
  return {
    login: (email, password, role) =>
      request('/auth/login', 'POST', { email, password, role }),
    register: (name, email, password) =>
      request('/auth/register', 'POST', { name, email, password }),
    addDoctor: (name, email, password, specialization) =>
      request('/doctors', 'POST', {
        name,
        email,
        password,
        specialization,
      }),
    doctors: (signal) => get('/doctors', signal),
    schedules: (date, specialization = '', signal) =>
      get(
        '/schedules/doctors?' +
          new URLSearchParams({
            date,
            ...(specialization ? { specialization } : {}),
          }),
        signal,
      ),
    create: (schedule_date, max_patients, doctor_id) =>
      request('/schedules', 'POST', { schedule_date, max_patients, doctor_id }),
    edit: (id, size) =>
      request(
        '/schedules/' + id,
        'PATCH',
        size ? { max_patients: size } : { schedule_status: 'cancelled' },
      ),
    slots: (id, signal) => get('/schedules/' + id + '/slots', signal),
    visits: (signal) => get('/appointments', signal),
    hold: (schedule_id, slot_id) => request('/holds', 'POST', { schedule_id, slot_id }),
    release: (schedule_id, slot_id, held_until) =>
      request('/holds', 'DELETE', { schedule_id, slot_id, held_until }),
    book: (s, slot_id, held_until) =>
      request('/appointments', 'POST', {
        schedule_id: s.schedule_id,
        slot_id,
        held_until,
        date: s.schedule_date,
      }),
    cancel: (id) => request('/appointments/' + id + '/cancel', 'PATCH'),
    start: (id, symptoms) =>
      request('/appointments/' + id + '/consultations', 'POST', {
        symptoms,
      }),
    record: (id, signal) => get('/consultations/' + id, signal),
    prescribe: (id, document) =>
      request('/consultations/' + id + '/prescriptions', 'POST', { document }),
    upload: (id, file) => {
      const data = new FormData()
      data.append('file', file)
      return request('/consultations/' + id + '/reports', 'POST', data)
    },
    complete: (id, diagnosis, notes) =>
      request('/consultations/' + id + '/complete', 'PATCH', {
        diagnosis,
        notes,
      }),
    async download(id, report) {
      const blob = await request(
        '/consultations/' + id + '/reports/' + report,
        'GET',
        undefined,
        true,
      )
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'report-' + report + '.pdf'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    },
  }
}
export const today = () =>
  new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' })
export const day = (date) =>
  new Date(date + 'T12:00:00Z').toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
