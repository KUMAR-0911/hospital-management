import Image from 'next/image'
import { useState } from 'react'
import { Credentials, Feedback, field } from './Common'
import { services } from '../services/api'
import { useAction } from '../hooks/useData'
export function SignIn({ login, expired, screen }) {
  const [role, set] = useState(screen === 'register' ? 'patient' : screen),
    [create, mode] = useState(screen === 'register'),
    [registered, done] = useState(false)
  const action = useAction()
  return (
    <main className="entry">
      <div className="access">
        <div className="auth">
          <h1>{create ? 'Create your account' : 'Welcome back'}</h1>
          <p>
            {create
              ? 'Register as a patient to book your first visit.'
              : 'Sign in to your Careway account.'}
          </p>
          {registered ? (
            <p role="status">Account created. Sign in as a patient.</p>
          ) : (
            expired && (
              <p role="alert">Session expired. Please sign in again.</p>
            )
          )}
          <form
            key={create ? 'register' : role}
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              const email = field(data, 'email'),
                password = String(data.get('password'))
              action.run(async () => {
                if (create) {
                  await services().register(
                    field(data, 'name'),
                    email,
                    password,
                  )
                  done(true)
                  mode(false)
                } else login(await services().login(email, password, role))
              })
            }}
          >
            <fieldset disabled={action.busy}>
              {!create && (
                <div className="roles">
                  {['patient', 'doctor', 'admin'].map((r) => (
                    <label key={r}>
                      <input
                        type="radio"
                        name="role"
                        checked={role === r}
                        onChange={() => {
                          set(r)
                          done(false)
                        }}
                      />
                      {r}
                    </label>
                  ))}
                </div>
              )}
              <Credentials create={create} />
              <button>{create ? 'Create patient account' : 'Sign in'} </button>
              <Feedback action={action} />
            </fieldset>
          </form>
          <div className="switch">
            {create ? 'Already registered?' : 'New patient?'}{' '}
            <button
              className="link"
              disabled={action.busy}
              onClick={() => {
                mode(!create)
                set('patient')
                done(false)
                action.clear()
              }}
            >
              {create ? 'Sign in' : 'Create an account'}
            </button>
          </div>
        </div>
      </div>
      <Image
        src="/access.webp"
        alt="Doctor reviewing a tablet with a patient"
        width={1095}
        height={1418}
        unoptimized
        preload
      />
    </main>
  )
}
