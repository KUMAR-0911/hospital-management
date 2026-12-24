import { useRef, useCallback, useContext, useState } from 'react'
import { LiveStatus } from '../hooks/LiveUpdates'
import { day } from '../services/api'
import { useAction, useData } from '../hooks/useData'
import { Feedback, State, TextField, field } from './Common'
import dynamic from 'next/dynamic'
const RecordView = dynamic(
  () => import('./RecordView').then((m) => m.RecordView),
  { loading: () => <p role="status">Loading visit…</p> },
)
import { RefreshCw } from 'lucide-react'
import { Empty, DoctorName } from './PortalUI'
export function Visits({
  directory: doctors,
  navigate,
  api,
  doctor,
  history,
  date,
}) {
  const visits = useData(api.visits, 'visits')
  const statusText = useContext(LiveStatus)
  const [specialty, choose] = useState('')
  const [focus, setFocus] = useState(null)
  function show(id) {
    setFocus(id)
    window.scrollTo(0, 0)
  }
  const [filter, set] = useState(date)
  const list = visits.data || []
  const active = list.find((v) => v.appointment_status === 'in_progress')
  const entries = history
    ? list
        .filter(
          (v) => v.consultation_id && v.appointment_status === 'completed',
        )
        .reverse()
    : doctor
      ? list.filter((v) => v.schedule_date === filter || v === active)
      : list
  const priority = { in_progress: 0, confirmed: 1, completed: 2, cancelled: 3 }
  const shown = history
    ? entries
    : [...entries].sort(
        (a, b) =>
          Number(a.schedule_date < date) - Number(b.schedule_date < date) ||
          priority[a.appointment_status] - priority[b.appointment_status] ||
          a.schedule_date.localeCompare(b.schedule_date) ||
          a.slot_id - b.slot_id,
      )
  const counts = (status) =>
    shown.filter(
      (v) => v.appointment_status === status && v.schedule_date === filter,
    ).length

  const dailyId = shown.find((v) => v.schedule_date === filter)?.schedule_id
  const loadCapacity = useCallback(
    (signal) => api.slots(dailyId, signal),
    [api, dailyId],
  )
  const capacity = useData(
    doctor && !history && dailyId && filter >= date ? loadCapacity : null,
  )
  const byId = new Map(doctors.data?.map((d) => [d.doctor_id, d]))
  const selected = list.find((v) => v.appointment_id === focus)
  const back = () => show(null)
  if (selected) {
    const editing = doctor && selected.appointment_status === 'in_progress'
    const start =
      doctor &&
      selected.appointment_status === 'confirmed' &&
      selected.schedule_date === date &&
      !active
    if (start || selected.consultation_id)
      return (
        <div className={start ? 'selection focus-card' : 'selection'}>
          <button className="link" onClick={back}>
            ←{' '}
            {history
              ? doctor
                ? 'Consultations'
                : 'Visit records'
              : doctor
                ? 'Patient queue'
                : 'My appointments'}
          </button>
          <h1>
            {start
              ? 'Start consultation'
              : editing
                ? 'Consultation'
                : 'Visit summary'}
          </h1>
          <div
            className={
              'patient-strip row ' + (!start && !editing ? 'summary-strip' : '')
            }
          >
            <Clinician
              item={byId.get(selected.doctor_id)}
              id={selected.doctor_id}
            />
            <strong>
              Patient #{selected.patient_id}
              <small>Patient</small>
            </strong>
            <span>{day(selected.schedule_date)}</span>
            <strong>
              Slot {selected.slot_id}
              <small>Queue number</small>
            </strong>
            <Status visit={selected} />
          </div>
          {start ? (
            <Start
              api={api}
              id={selected.appointment_id}
              refresh={visits.refresh}
            />
          ) : (
            <RecordView
              key={selected.consultation_id}
              api={api}
              live={!doctor && selected.appointment_status === 'in_progress'}
              id={selected.consultation_id}
              edit={editing}
              refresh={() => {
                visits.refresh()
                back()
              }}
            />
          )}
        </div>
      )
  }
  const featured = shown.filter(
    (v) =>
      v.appointment_status === 'in_progress' ||
      (!doctor &&
        v.schedule_date >= date &&
        v.appointment_status === 'confirmed'),
  )
  const featuredIds = new Set(featured.map((v) => v.appointment_id))
  const remaining = shown.filter((v) => !featuredIds.has(v.appointment_id))
  const rows = doctor
    ? remaining
    : remaining
        .filter(
          (v) =>
            !specialty || byId.get(v.doctor_id)?.specialization === specialty,
        )
        .sort((a, b) => b.schedule_date.localeCompare(a.schedule_date))
  return (
    <>
      {doctor && !history && (
        <div className="queue-tools">
          <label>
            Queue date
            <input
              type="date"
              value={filter}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <dl>
            <div>
              <dt>Booked slots</dt>
              <dd>
                {visits.data
                  ? counts('confirmed') +
                    counts('in_progress') +
                    counts('completed')
                  : '—'}
                {capacity.data?.length > 0 && ' / ' + capacity.data.length}
              </dd>
            </div>
            {Object.entries({
              confirmed: 'Waiting',
              in_progress: 'In consultation',
              completed: 'Completed',
            }).map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{visits.data ? counts(key) : '—'}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      <div className="row visit-tools">
        <div>
          {history ? (
            'Completed consultations, prescriptions and PDF reports.'
          ) : (
            <span
              aria-live="polite"
              className={
                statusText === 'Live updates connected.' ? 'connected' : ''
              }
            >
              {statusText}
            </span>
          )}
        </div>
        <button className="link" onClick={visits.refresh}>
          <RefreshCw size={18} />
          Refresh
        </button>
      </div>
      <State query={visits} />
      <State query={doctors} />
      {visits.data && !shown.length && (
        <Empty
          icon={history ? 'records' : 'calendar'}
          title={
            history
              ? 'No completed consultations yet'
              : doctor
                ? 'No appointments for this date'
                : 'No upcoming appointments'
          }
        >
          {history
            ? 'Completed visits will appear here.'
            : doctor
              ? 'New bookings appear here automatically while connected.'
              : 'Choose Find a doctor to book a visit.'}
        </Empty>
      )}

      {featured.map((v) => (
        <section
          className={
            doctor ? 'visit featured current-patient' : 'visit featured'
          }
          key={v.appointment_id}
        >
          <div className="row">
            <h3>
              {doctor
                ? 'Current patient'
                : v.schedule_date === date
                  ? 'Today’s appointment'
                  : 'Upcoming appointment'}
            </h3>
            <Status visit={v} />
          </div>
          <div className="row">
            {doctor ? (
              <strong>Patient #{v.patient_id}</strong>
            ) : (
              <Clinician item={byId.get(v.doctor_id)} id={v.doctor_id} />
            )}
            <strong>
              {day(v.schedule_date)}
              <small>Appointment date</small>
            </strong>
            <strong>
              Slot {v.slot_id}
              <small>Your queue number</small>
            </strong>
            {v.consultation_id ? (
              <button onClick={() => show(v.appointment_id)}>
                {doctor ? 'Resume consultation' : 'View summary'}
              </button>
            ) : (
              <PatientActions
                api={api}
                visit={v}
                clinician={byId.get(v.doctor_id)}
                refresh={visits.refresh}
                live={v.schedule_date === date}
              />
            )}
          </div>
        </section>
      ))}
      {remaining.length > 0 && (
        <>
          <div className="row table-head">
            <h2>
              {doctor && !history ? 'Next in queue' : 'Appointment history'}
            </h2>
            {doctor && !history && (
              <button className="link" onClick={() => navigate(2)}>
                View appointment history
              </button>
            )}
            {!doctor && (
              <select
                aria-label="Filter appointment history"
                value={specialty}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">All specialties</option>
                {[
                  ...new Set(
                    remaining
                      .map((v) => byId.get(v.doctor_id)?.specialization)
                      .filter(Boolean),
                  ),
                ].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            )}
          </div>
          <div className="visit-table">
            <table>
              <thead>
                <tr>
                  <th>{doctor ? 'Patient' : 'Doctor'}</th>
                  <th>Visit date</th>
                  <th>Slot</th>
                  <th>Status</th>
                  <th>{doctor ? 'Action' : 'Visit record'}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((v) => (
                  <tr key={v.appointment_id}>
                    <td>
                      {doctor ? (
                        'Patient #' + v.patient_id
                      ) : (
                        <Clinician
                          id={v.doctor_id}
                          item={byId.get(v.doctor_id)}
                        />
                      )}
                    </td>
                    <td>{day(v.schedule_date)}</td>
                    <td>{v.slot_id}</td>
                    <td>
                      <Status visit={v} />
                    </td>
                    <td>
                      {v.consultation_id ? (
                        <button
                          className="link"
                          onClick={() => show(v.appointment_id)}
                        >
                          View summary
                        </button>
                      ) : doctor &&
                        !active &&
                        v.schedule_date === date &&
                        v.appointment_status === 'confirmed' ? (
                        <button
                          className="link"
                          onClick={() => show(v.appointment_id)}
                        >
                          Start consultation
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}
function Status({ visit }) {
  return (
    <strong className={'status ' + visit.appointment_status}>
      {visit.appointment_status.replace('_', ' ')}
    </strong>
  )
}
function Clinician({ item, id }) {
  return item ? <DoctorName doctor={item} /> : <strong>Doctor #{id}</strong>
}
function PatientActions({ api, visit: v, clinician, refresh, live }) {
  const modal = useRef(null)
  const action = useAction()
  return (
    <div className="inset row">
      {live && <Queue api={api} v={v} />}
      <button
        className="danger"
        disabled={action.busy}
        onClick={() => {
          window.scrollTo(0, 0)
          modal.current.showModal()
        }}
      >
        Cancel appointment
      </button>
      <dialog ref={modal} aria-label="Cancel appointment">
        <button className="link" onClick={() => modal.current.close()}>
          ← My appointments
        </button>
        <h2>Cancel appointment?</h2>
        <div className="cancel-info">
          <Clinician item={clinician} id={v.doctor_id} />
          <div className="row">
            {day(v.schedule_date)}
            <strong>Queue slot {v.slot_id}</strong>
          </div>
        </div>
        <p>
          Cancelling will release your slot for another patient. If you change
          your mind, you’ll need to book a new appointment.
        </p>
        <form method="dialog">
          <button className="outline">Keep appointment</button>
          <button
            className="danger"
            onClick={() => {
              action.run(async () => {
                await api.cancel(v.appointment_id)
                refresh()
              }, 'Appointment cancelled.')
            }}
          >
            Cancel appointment
          </button>
        </form>
      </dialog>
      <Feedback action={action} />
    </div>
  )
}
function Queue({ api, v }) {
  const slots = useData(
    useCallback(
      (signal) => api.slots(v.schedule_id, signal),
      [api, v.schedule_id],
    ),
    'queue:' + v.schedule_id,
  )
  const current = slots.data?.find((s) => s.slot_status === 'in_progress')
  const earlier = slots.data?.filter(
    (s) => s.slot_id < v.slot_id && s.slot_status === 'booked',
  ).length
  return (
    <>
      <State query={slots} />
      {slots.data && !slots.error && (
        <strong aria-live="polite" title={earlier + ' earlier slots waiting'}>
          {current ? 'Slot ' + current.slot_id : '—'}
          <small>Now serving</small>
        </strong>
      )}
    </>
  )
}
function Start({ api, id, refresh }) {
  const action = useAction()
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const symptoms = field(new FormData(e.currentTarget), 'symptoms')
          action.run(async () => {
            await api.start(id, symptoms)
            refresh()
          }, 'Consultation started.')
        }}
      >
        <fieldset disabled={action.busy}>
          <TextField name="symptoms" label="Symptoms" />
          <small>Start this visit when the patient is ready to be seen.</small>
          <button>Start consultation</button>
          <Feedback action={action} />
        </fieldset>
      </form>
    </>
  )
}
