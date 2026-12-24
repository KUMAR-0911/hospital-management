'use client'
import { useState, useMemo, useEffect } from 'react'
import { day, services, today } from '../services/api'
import { ChevronDown, UserRound } from 'lucide-react'
import { DoctorAvatar } from './DoctorAvatar'
import { useData } from '../hooks/useData'

import { Brand } from './Brand'
import dynamic from 'next/dynamic'
import { LiveUpdates } from '../hooks/LiveUpdates'

const loading = () => (
  <div
    className="skeleton motion-safe:animate-pulse"
    role="status"
    aria-label="Loading screen"
  />
)
const Booking = dynamic(() => import('./Booking').then((m) => m.Booking), {
  loading,
})
const Visits = dynamic(() => import('./Visits').then((m) => m.Visits), {
  loading,
})
const Schedules = dynamic(
  () => import('./Schedules').then((m) => m.Schedules),
  { loading },
)
const RegisterDoctor = dynamic(
  () => import('./Schedules').then((m) => m.RegisterDoctor),
  { loading },
)

const sections = {
  patient: ['Find a doctor', 'My appointments', 'Visit records'],
  doctor: ['Patient queue', 'My schedule', 'Consultations'],
  admin: ['Schedules', 'Doctors'],
}
const captions = {
  patient: [
    '',
    'Your next visit and past appointments.',
    'Completed visits, prescriptions and reports.',
  ],
  doctor: [
    '',
    'Set your daily patient limit and check upcoming bookings.',
    'Review completed consultations.',
  ],
  admin: [
    'Review daily availability and set patient limits for each doctor.',
    'Create a doctor account for a new member of the care team.',
  ],
}
export default function Portal({ session, expire, signOut }) {
  const api = useMemo(() => services(session, expire), [session, expire])
  const { role } = session
  const [revision, resetView] = useState(0)
  const [page, select] = useState(session.destination || 0),
    [notice, tell] = useState(''),
    [date, change] = useState(today)
  useEffect(() => {
    // The API calendar rolls over at midnight in Asia/Kolkata.
    const nextMidnight = Date.parse(date + 'T00:00:00+05:30') + 86400000
    const timer = setTimeout(
      () => change(today()),
      Math.max(0, nextMidnight - Date.now() + 100),
    )
    return () => clearTimeout(timer)
  }, [date])
  const directory = useData(api.doctors)
  const clinician =
    role === 'doctor'
      ? directory.data?.find((d) => d.doctor_id === session.id)
      : null
  const [created, remember] = useState([])
  const menu = sections[role]
  const navigate = (i) => {
    select(i)
    tell('')
    window.scrollTo(0, 0)
  }
  const title =
    role === 'admin' ? (page ? 'Add a doctor' : 'Manage schedules') : menu[page]
  const caption =
    role === 'doctor' && page === 0
      ? [day(date), clinician?.specialization].filter(Boolean).join(' · ')
      : captions[role][page]
  return (
    <>
      <header className="portal-head">
        <div className="wrap row">
          <Brand />
          <details
            className="account"
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                event.currentTarget.open = false
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') event.currentTarget.open = false
            }}
          >
            <summary>
              {clinician ? (
                <DoctorAvatar doctor={clinician} />
              ) : (
                <i className={role}>
                  <UserRound size={20} />
                </i>
              )}
              <span>
                {role === 'admin' ? (
                  <>
                    {role + ' #' + session.id}
                    <small>{role}</small>
                  </>
                ) : (
                  session.name || clinician?.name || 'My account'
                )}
              </span>
              <ChevronDown size={17} />
            </summary>
            <button onClick={signOut}>Sign out</button>
          </details>
        </div>
        <div className="navigation">
          <nav className="wrap" aria-label="Portal">
            {menu.map((label, i) => (
              <button
                key={label}
                style={{ order: role === 'doctor' && i === 1 ? 3 : i }}
                aria-current={page === i ? 'page' : undefined}
                onClick={() => {
                  if (page === i) resetView((n) => n + 1)
                  navigate(i)
                }}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </header>
      <main className="wrap portal" key={page + '-' + revision}>
        <div className="page-title row">
          <div>
            <h1>{title}</h1>
            {caption && <p>{caption}</p>}
          </div>
          {role === 'patient' && page === 1 && (
            <button onClick={() => navigate(0)}>Book an appointment</button>
          )}
          {role === 'doctor' && page === 0 && (
            <button onClick={() => navigate(1)}>Create schedule</button>
          )}
        </div>
        {notice && <p role="status">{notice}</p>}
        {role === 'admin' ? (
          page === 0 ? (
            <Schedules api={api} doctors={directory} admin />
          ) : (
            <RegisterDoctor api={api} doctors={directory} />
          )
        ) : role === 'patient' && page === 0 ? (
          <Booking
            doctors={directory}
            patientId={session.id}
            doctorId={session.doctorId}
            initial={session.specialty}
            api={api}
            booked={(message) => {
              tell(message)
              select(1)
            }}
          />
        ) : role === 'doctor' && page === 1 ? (
          <Schedules
            doctors={directory}
            api={api}
            clinician={clinician}
            created={created}
            remember={remember}
          />
        ) : (
          <LiveUpdates token={session.token}>
            <Visits
              directory={directory}
              navigate={navigate}
              api={api}
              doctor={role === 'doctor'}
              history={page === 2}
              date={date}
            />
          </LiveUpdates>
        )}
      </main>
    </>
  )
}
