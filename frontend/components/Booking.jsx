import { useState, useCallback } from 'react'
import { day, today } from '../services/api'
import { useData, useAction } from '../hooks/useData'
import { State, Feedback, DateField } from './Common'
import { DoctorName, Empty } from './PortalUI'
import { DoctorAvatar } from './DoctorAvatar'
import { CalendarDays } from 'lucide-react'

export function Booking({
  doctors,
  api,
  booked,
  doctorId,
  initial,
  patientId,
}) {
  const [date, setDate] = useState(today)
  const [specialty, setSpecialty] = useState(initial || '')
  const [query, search] = useState({ date, specialty, doctorId })
  const [selection, select] = useState(null)
  if (selection)
    return (
      <Slots
        api={api}
        schedule={selection}
        patientId={patientId}
        booked={booked}
        back={() => select(null)}
      />
    )
  return (
    <>
      <p>Select a date and specialty to see who is available.</p>
      <form
        className="search-tools filters"
        onSubmit={(event) => {
          event.preventDefault()
          search({ date, specialty, doctorId: null })
        }}
      >
        <DateField date={date} onChange={setDate} />
        <label>
          Specialty
          <select
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
          >
            <option value="">All specialties</option>
            {[...new Set(doctors.data?.map((d) => d.specialization))]
              .sort()
              .map((s) => (
                <option key={s}>{s}</option>
              ))}
          </select>
        </label>
        <button>Search doctors</button>
      </form>
      <State query={doctors} />
      <Results
        key={JSON.stringify(query)}
        api={api}
        query={query}
        select={select}
      />
    </>
  )
}
function Results({ api, query, select }) {
  const schedules = useData(
    useCallback(
      (signal) => api.schedules(query.date, query.specialty, signal),
      [api, query],
    ),
  )
  const list = schedules.data?.filter(
    (s) => !query.doctorId || s.doctor_id === query.doctorId,
  )
  return (
    <>
      <div className="row">
        <h2>Available doctors</h2>
        <small>
          {list?.length ?? 0} doctors · {day(query.date)}
        </small>
      </div>
      <State query={schedules} />
      {list?.length === 0 && (
        <Empty title="No doctors scheduled for this search">
          Choose another day or specialty.
        </Empty>
      )}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {list?.map((s) => (
          <article key={s.schedule_id} className="doctor-card">
            <DoctorAvatar doctor={s} large />
            <h3>{s.name}</h3>
            {s.specialization}
            <strong className="available flex items-center gap-2">
              <CalendarDays size={17} />
              {s.available_slots} slots available
            </strong>
            <button
              className="outline"
              disabled={!s.available_slots}
              onClick={() => select(s)}
            >
              {s.available_slots ? 'View slots' : 'Fully booked'}
            </button>
          </article>
        ))}
      </div>
    </>
  )
}
function Slots({ api, schedule: s, patientId, booked, back }) {
  const slots = useData(
    useCallback((signal) => api.slots(s.schedule_id, signal), [api, s]),
  )
  const [slot, set] = useState(null)
  const action = useAction()
  function confirm() {
    action.run(async () => {
      try {
        await api.book(s, slot)
        booked(
          'Booked with ' +
            s.name +
            ' on ' +
            day(s.schedule_date) +
            ' · Slot ' +
            slot,
        )
      } catch (error) {
        set(null)
        slots.refresh()
        throw error
      }
    })
  }
  return (
    <div className="selection">
      <button className="link" onClick={back} disabled={action.busy}>
        ← All available doctors
      </button>
      <h1>Choose a slot</h1>
      <p>
        Your slot number determines your place in the queue, not an exact
        arrival time.
      </p>
      <div className="grid lg:grid-cols-[2fr_1fr] gap-6 items-start">
        <section className="panel">
          <DoctorName doctor={s} />
          <div className="row">
            <h2>{day(s.schedule_date)}</h2>
            <strong className="available">
              {slots.data?.filter((x) => x.slot_status === 'available').length}{' '}
              slots available
            </strong>
          </div>
          <State query={slots} />
          <div className="slots">
            {slots.data?.map((x) => (
              <button
                key={x.slot_id}
                disabled={action.busy || x.slot_status !== 'available'}
                title={x.slot_status}
                aria-pressed={slot === x.slot_id}
                onClick={() => set(x.slot_id)}
              >
                {String(x.slot_id).padStart(2, '0')}
              </button>
            ))}
          </div>
          <div className="legend">
            <span>Available</span>
            <span>Selected</span>
            <span>Booked</span>
          </div>
        </section>
        <aside className="summary-box">
          <h2>Appointment summary</h2>
          {Object.entries({
            Patient: '#' + patientId,
            Doctor: s.name,
            Date: day(s.schedule_date),
            'Queue slot': slot ? String(slot).padStart(2, '0') : '—',
          }).map(([label, value]) => (
            <p className="row" key={label}>
              {label}
              <strong>{value}</strong>
            </p>
          ))}
          <button disabled={!slot || action.busy} onClick={confirm}>
            Confirm appointment
          </button>
          <Feedback action={action} />
          <p>
            You can cancel a confirmed appointment on or before the day of your
            visit.
          </p>
        </aside>
      </div>
    </div>
  )
}
