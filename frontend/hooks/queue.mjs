export function watchQueue(load, save, doctor, page = document, history = false) {
  let pending, timer, stopped = false

  function pause() {
    clearInterval(timer)
    pending?.abort()
    pending = null
  }

  async function refresh() {
    if (page.hidden || pending) return
    const controller = new AbortController()
    pending = controller
    try {
      const data = await load(controller.signal)
      if (controller.signal.aborted) return
      save({ data, error: '', updated: new Date() })
      const active = doctor || data.some(v =>
        ['confirmed', 'in_progress'].includes(v.appointment_status))
      if (stopped && active && !history) timer = setInterval(refresh, 240_000)
      stopped = history || !active
      if (stopped) clearInterval(timer)
    } catch (error) {
      if (!controller.signal.aborted) save({ error: error.message })
    } finally {
      if (pending === controller) pending = null
    }
  }

  function visible() {
    pause()
    if (!page.hidden && !stopped) {
      if (!history) timer = setInterval(refresh, 240_000)
      void refresh()
    }
  }

  page.addEventListener('visibilitychange', visible)
  visible()
  return {
    refresh,
    reload() {
      stopped = false
      visible()
    },
    dispose() {
      page.removeEventListener('visibilitychange', visible)
      pause()
    },
  }
}
