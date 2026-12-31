import { useState, useEffect, useCallback, useRef } from 'react'
import { watchQueue } from './queue.mjs'

export function useVisits(load, doctor, history) {
  const [result, save] = useState({})
  const watcher = useRef()
  useEffect(() => {
    const queue = watchQueue(
      load,
      patch => save(previous => ({ ...previous, ...patch })),
      doctor,
      document,
      history,
    )
    watcher.current = queue
    return () => queue.dispose()
  }, [load, doctor, history])
  return {
    ...result,
    refresh: () => watcher.current.refresh(),
    reload: () => watcher.current.reload(),
  }
}

export function useData(load) {
  const [result, save] = useState({ source: null, data: undefined, error: '' })
  const [version, bump] = useState(0)
  const refresh = useCallback(() => bump((n) => n + 1), [])
  useEffect(() => {
    if (!load) return
    const controller = new AbortController()
    const { signal } = controller
    async function run() {
      // Skip requests discarded by Strict Mode's initial setup and cleanup.
      if (signal.aborted) return
      try {
        const data = await load(signal)
        if (!signal.aborted) save({ source: load, version, data, error: '' })
      } catch (error) {
        if (!signal.aborted)
          save({ source: load, version, data: undefined, error: error.message })
      }
    }
    queueMicrotask(run)
    return () => controller.abort()
  }, [load, version])
  const current = load && result.source === load
  return {
    loading: !current || result.version !== version,
    data: current ? result.data : undefined,
    error: current ? result.error : '',
    refresh,
  }
}
export function useAction() {
  const [busy, set] = useState(false),
    [error, fail] = useState(''),
    [message, tell] = useState('')
  const lock = useRef(false)
  async function run(task, success = '') {
    if (lock.current) return
    lock.current = true
    set(true)
    fail('')
    tell('')
    try {
      await task()
      tell(success)
    } catch (e) {
      fail(e.message)
    } finally {
      set(false)
      lock.current = false
    }
  }
  return {
    busy,
    error,
    message,
    run,
    clear: () => {
      fail('')
      tell('')
    },
  }
}
