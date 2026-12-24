import { useState, useEffect, useCallback, useRef } from 'react'
import { useUpdates } from './LiveUpdates'
export function useData(load, topic) {
  const [result, save] = useState({ source: null, data: undefined, error: '' })
  const [version, bump] = useState(0)
  const refresh = useCallback(() => bump((n) => n + 1), [])
  useUpdates(topic, refresh)
  useEffect(() => {
    if (!load) return
    const controller = new AbortController()
    const { signal } = controller
    async function run() {
      // Skip requests discarded by Strict Mode's initial setup and cleanup.
      if (signal.aborted) return
      try {
        const data = await load(signal)
        if (!signal.aborted) save({ source: load, data, error: '' })
      } catch (error) {
        if (!signal.aborted)
          save({ source: load, data: undefined, error: error.message })
      }
    }
    queueMicrotask(run)
    return () => controller.abort()
  }, [load, version])
  const current = load && result.source === load
  return {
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
