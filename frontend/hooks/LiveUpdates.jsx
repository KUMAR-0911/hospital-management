import { createContext, useContext, useEffect, useState } from 'react'
import { apiBase } from '../services/api'
const Connection = createContext(null)
export const LiveStatus = createContext('Connecting to live updates…')
export function LiveUpdates({ token, children }) {
  const [listeners] = useState(() => new Map())
  const [status, setStatus] = useState('Connecting to live updates…')
  useEffect(() => {
    let closed = false
    let socket
    function offline() {
      if (!closed) setStatus('Live updates unavailable. Use Refresh.')
    }
    async function connect() {
      const { io } = await import('socket.io-client')
      if (closed) return
      socket = io(new URL(apiBase(), window.location.href).origin, {
        transports: ['websocket'],
        auth: { token },
        autoConnect: false,
      })
      socket.on('connect', () => {
        setStatus('Live updates connected.')
        // Reconcile only subscriptions present during the handshake or outage.
        for (const refresh of listeners.keys()) refresh()
      })
      socket.on('changed', (name) => {
        for (const [refresh, topic] of listeners) if (topic === name) refresh()
      })
      socket.on('disconnect', offline)
      socket.on('connect_error', offline)
      socket.connect()
    }
    connect().catch(offline)
    return () => {
      closed = true
      socket?.removeAllListeners()
      socket?.disconnect()
    }
  }, [token, listeners])
  return (
    <Connection.Provider value={listeners}>
      <LiveStatus.Provider value={status}>{children}</LiveStatus.Provider>
    </Connection.Provider>
  )
}
export function useUpdates(topic, refresh) {
  const listeners = useContext(Connection)
  useEffect(() => {
    if (!listeners || !topic) return
    listeners.set(refresh, topic)
    return () => {
      listeners.delete(refresh)
    }
  }, [listeners, topic, refresh])
}
