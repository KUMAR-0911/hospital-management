import { useCallback, useState, useRef, useEffect } from 'react'
import { day, today } from '../services/api'
import { useAction, useData } from '../hooks/useData'
import { DateField, State, Feedback, Credentials, field } from './Common'
import { DoctorName, Empty } from './PortalUI'
export function RegisterDoctor({ api, doctors }) {
  const action = useAction()
  return (
    <div className="registration">
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault()
          const form = e.currentTarget,
            d = new FormData(form)
          action.run(async () => {
            await api.addDoctor(
              field(d, 'name'),
              field(d, 'email'),
              String(d.get('password')),
              field(d, 'specialization'),
            )
            form.reset()
            doctors.refresh()
          }, 'Doctor registered. You can now create their schedule.')
        }}
      >
        <fieldset disabled={action.busy}>
          <h2>Doctor details</h2>
          <Credentials doctor create />
          <button>Create doctor account</button>
          <Feedback action={action} />
        </fieldset>
      </form>
      <div className="guidance">
        <div className="row">
          <h2>Active doctors</h2>
          <small>{doctors.data?.length} doctors</small>
        </div>
        <State query={doctors} />
        {doctors.data?.length === 0 && <p>No active doctors yet.</p>}
        {doctors.data?.map((d) => (
          <section key={d.doctor_id} className="directory row">
            <span className="status confirmed order-last">Active</span>
            <DoctorName doctor={d} />
          </section>
        ))}
      </div>
    </div>
  )
}
function Capacity({ initial = 20, preview = false }) {
  const [size, update] = useState(initial)
  return (
    <label>
      Maximum patients
      <input
        name="size"
        type="number"
        min={1}
        max={1000}
        required
        defaultValue={initial}
        onChange={(e) => update(Number(e.target.value))}
      />
      <small>Enter a number from 1 to 1,000.</small>
      {preview && size >= 1 && size <= 1000 && (
        <span className="capacity-note">
          {size} queue slots
          <small>
            Patients can reserve one of these slots for the selected day.
          </small>
        </span>
      )}
    </label>
  )
}
export function Schedules({
  doctors,
  api,
  admin = false,
  clinician = null,
  created = [],
  remember = undefined,
}) {
  const [date, set] = useState(today)
  return (
    <div className="schedule-layout">
      <div className="schedule-date">
        <h2>New schedule</h2>
        <DateField label="Schedule date" date={date} onChange={set} />
      </div>
      {date >= today() ? (
        <Daily
          doctors={doctors}
          created={created}
          remember={remember}
          clinician={clinician}
          key={admin ? date : 'own'}
          api={api}
          admin={admin}
          date={date}
        />
      ) : (
        <p>Choose today or a later date.</p>
      )}
    </div>
  )
}
function Daily({ doctors, api, admin, date, created, remember, clinician }) {
  const [specialty, choose] = useState('')
  const [formVersion, resetFields] = useState(0)
  const loadSchedules = useCallback(
    (signal) => api.schedules(date, '', signal),
    [api, date],
  )
  const list = useData(admin ? loadSchedules : null)
  const action = useAction()
  return (
    <>
      <form
        className="schedule-form"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          const d = new FormData(e.currentTarget)
          const capacity = Number(d.get('size'))
          action.run(
            async () => {
              const result = await api.create(
                date,
                capacity,
                admin ? Number(d.get('doctor')) : undefined,
              )
              resetFields((version) => version + 1)
              if (admin) list.refresh()
              else if (result?.schedule_id)
                remember((prev) => [...prev, result])
            },
            'Schedule created for ' +
              day(date) +
              ' · ' +
              capacity +
              (capacity === 1 ? ' slot' : ' slots'),
          )
        }}
      >
        {admin && <State query={doctors} />}
        <fieldset key={formVersion} disabled={action.busy}>
          {admin && (
            <label>
              Doctor
              <select name="doctor" required defaultValue="">
                <option value="">Select doctor</option>
                {doctors.data?.map((d) => (
                  <option value={d.doctor_id} key={d.doctor_id}>
                    {d.name} · {d.specialization} (#{d.doctor_id})
                  </option>
                ))}
              </select>
            </label>
          )}
          <Capacity preview />
          <button>Create schedule</button>
        </fieldset>
        <Feedback action={action} />
      </form>
      {admin ? (
        <div className="daily-list">
          <h2>Scheduled doctors</h2>
          <select
            aria-label="Specialty"
            value={specialty}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">All specialties</option>
            {[...new Set(list.data?.map((d) => d.specialization))].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <p>{day(date)}</p>
          <State query={list} />
          {list.data?.length === 0 && (
            <Empty title="No open schedules">
              Create a schedule for this day or choose another date.
            </Empty>
          )}
          {list.data
            ?.filter((s) => !specialty || s.specialization === specialty)
            .map((s) => (
              <ScheduleRow
                key={s.schedule_id}
                api={api}
                schedule={s}
                refresh={list.refresh}
              />
            ))}
        </div>
      ) : (
        <div className="guidance">
          <OwnSchedules api={api} clinician={clinician} created={created} />
        </div>
      )}
    </>
  )
}
function ScheduleRow({ api, schedule: s, refresh }) {
  const [open, set] = useState(false)
  return (
    <section className="directory">
      <div className="row">
        <DoctorName doctor={s} />
        <LoadBar total={s.max_patients} used={s.max_patients - s.available_slots} />
        <button
          className="outline"
          aria-expanded={open}
          onClick={() => set(!open)}
        >
          {open ? 'Close' : 'Manage'}
        </button>
      </div>
      {open && (
        <Edit
          api={api}
          s={s}
          dismiss={() => set(false)}
          saved={() => {
            set(false)
            refresh()
          }}
        />
      )}
    </section>
  )
}
function Edit({ api, s, saved, dismiss }) {
  const modal = useRef(null)
  useEffect(() => {
    window.scrollTo(0, 0)
    const dialog = modal.current
    dialog.showModal()
  }, [])

  const action = useAction()
  function change(size) {
    action.run(async () => {
      await api.edit(s.schedule_id, size)
      saved()
    })
  }
  return (
    <>
      <dialog
        className="editor"
        ref={modal}
        onClose={dismiss}
        aria-label="Edit schedule"
      >
        <button className="link" onClick={() => modal.current.close()}>
          ← Manage schedules
        </button>
        <h2>Edit schedule</h2>
        <div className="patient-strip row">
          <DoctorName doctor={s} />
          {day(s.schedule_date)}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            change(Number(new FormData(e.currentTarget).get('size')))
          }}
        >
          <fieldset disabled={action.busy}>
            <LoadBar total={s.max_patients} used={s.max_patients - s.available_slots} />
            <Capacity initial={s.max_patients} />
            <button>Save changes</button>
            <div className="danger-zone">
              <strong>Cancel this schedule</strong>
              <p>
                This will close the entire day’s schedule, not just one
                patient’s appointment.
              </p>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  if (
                    confirm(
                      'Cancel the schedule for ' +
                        s.name +
                        ' on ' +
                        day(s.schedule_date) +
                        '? This cannot be undone.',
                    )
                  )
                    change()
                }}
              >
                Cancel schedule
              </button>
            </div>
          </fieldset>
          <Feedback action={action} />
        </form>
      </dialog>
    </>
  )
}

function LoadBar({ total, used }) {
  return (
    <div className="load-bar">
      {used} of {total} held or booked
      <progress aria-label="Held or booked slots" value={used} max={total} />
    </div>
  )
}
function OwnSchedules({ api, created, clinician }) {
  const visits = useData(api.visits)
  const dates = [
    ...new Map(
      [...created, ...(visits.data || [])]
        .filter((v) => v.schedule_date >= today())
        .map((v) => [v.schedule_id, v.schedule_date]),
    ),
  ].sort((a, b) => a[1].localeCompare(b[1]))
  return (
    <>
      <div className="row">
        <h2>Upcoming dates</h2>
        <small>
          {new Date(
            (dates[0]?.[1] || today()) + 'T12:00:00Z',
          ).toLocaleDateString('en-IN', {
            month: 'long',
            year: 'numeric',
            timeZone: 'Asia/Kolkata',
          })}
        </small>
      </div>
      {clinician && (
        <div className="patient-strip">
          <DoctorName doctor={clinician} />
        </div>
      )}
      <State query={visits} />
      {dates.map(([id, value]) => (
        <CapacitySummary key={id} api={api} id={id} date={value} />
      ))}
      <small>
        Includes schedules with appointment history and dates created during
        this session.
      </small>
    </>
  )
}
function CapacitySummary({ api, id, date }) {
  const slots = useData(
    useCallback((signal) => api.slots(id, signal), [api, id]),
  )
  const total = slots.data?.length
  const free = slots.data?.filter((x) => x.slot_status === "AVAILABLE").length
  return (
    <section className="directory row">
      <div className="flex items-center gap-3">
        <b className="date-icon">{date.slice(-2)}</b>
        <strong>
          {new Date(date + 'T12:00:00Z').toLocaleDateString('en-IN', {
            weekday: 'long',
            timeZone: 'Asia/Kolkata',
          })}
          <small>{day(date)}</small>
        </strong>
      </div>
      <State query={slots} />
      {total > 0 && (
        <>
          <LoadBar total={total} used={total - free} />
          <strong className="available">{free} open slots</strong>
        </>
      )}
      {total === 0 && <small>Unavailable</small>}
    </section>
  )
}
