import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { specialties } from './DoctorAvatar'
import { today } from '../services/api'
export function State({ query }) {
  if (query.error)
    return (
      <div role="alert">
        {query.error}{' '}
        <button className="link" onClick={query.refresh}>
          Retry
        </button>
      </div>
    )
  return query.data === undefined ? (
    <div
      role="status"
      aria-label="Loading"
      className="skeleton motion-safe:animate-pulse"
    />
  ) : null
}
export function Feedback({ action }) {
  return (
    <>
      {action.error && <p role="alert">{action.error}</p>}
      <span role="status">{action.busy ? 'Please wait…' : action.message}</span>
    </>
  )
}
export function DateField({ date, onChange, label = 'Appointment date' }) {
  return (
    <label>
      {label}
      <input
        type="date"
        required
        min={today()}
        value={date}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
export function Credentials({ create = false, doctor = false }) {
  const [visible, toggle] = useState(false)
  return (
    <>
      {create && (
        <label>
          Full name
          <input
            name="name"
            placeholder="Enter full name"
            autoComplete={doctor ? 'off' : 'name'}
            required
            pattern=".*\S.*"
            maxLength={100}
          />
        </label>
      )}

      <label>
        Email address
        <input
          name="email"
          placeholder="you@example.com"
          autoComplete={doctor ? 'off' : 'username'}
          type="email"
          required
          maxLength={254}
        />
      </label>
      <div className="password">
        <label>
          Password
          <input
            name="password"
            placeholder={create ? 'Create a password' : 'Enter your password'}
            required
            type={visible ? 'text' : 'password'}
            autoComplete={create ? 'new-password' : 'current-password'}
            minLength={10}
            maxLength={72}
            onInput={(e) => {
              const el = e.currentTarget
              el.setCustomValidity(
                new TextEncoder().encode(el.value).length > 72
                  ? 'Use a password of at most 72 bytes.'
                  : '',
              )
            }}
          />
        </label>
        <button
          aria-label={visible ? 'Hide password' : 'Show password'}
          type="button"
          className="link"
          onClick={() => toggle(!visible)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {create && (
        <small>Use at least 10 characters and at most 72 bytes.</small>
      )}
      {doctor && (
        <label>
          Specialization
          <input
            name="specialization"
            list="specializations"
            placeholder="Select a specialty"
            required
            pattern=".*\S.*"
            maxLength={100}
          />
          <datalist id="specializations">
            {specialties.map(([name]) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
      )}
    </>
  )
}
export const field = (data, key) => String(data.get(key) || '').trim()
export function TextField({ name, label }) {
  return (
    <label>
      {label}
      <textarea
        required
        name={name}
        rows={3}
        maxLength={5000}
        onInput={(e) =>
          e.currentTarget.setCustomValidity(
            e.currentTarget.value.trim() ? '' : 'Enter text.',
          )
        }
      />
    </label>
  )
}
