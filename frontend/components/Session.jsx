'use client'
import dynamic from 'next/dynamic'
import { useState, useEffect, useCallback } from 'react'
import { SignIn } from './SignIn'
const Portal = dynamic(() => import('./Portal'), {
  loading: () => <p role="status">Opening your portal…</p>,
})
export default function Session({
  screen,
  destination,
  doctorId,
  specialty,
  children,
}) {
  const [session, login] = useState(),
    [expired, expire] = useState(false)
  const logout = useCallback(() => {
    login(undefined)
    expire(true)
  }, [])
  useEffect(() => {
    if (session) {
      const timer = setTimeout(logout, 3600000)
      return () => clearTimeout(timer)
    }
  }, [session, logout])
  if (!session)
    return (
      <>
        {children}
        <SignIn
          screen={screen}
          expired={expired}
          login={(user) =>
            login(
              user.role === 'patient'
                ? { ...user, destination, doctorId, specialty }
                : user,
            )
          }
        />
      </>
    )
  return (
    <Portal
      session={session}
      expire={logout}
      signOut={() => {
        login(undefined)
        window.location.replace('/')
      }}
    />
  )
}
