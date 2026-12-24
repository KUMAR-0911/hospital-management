import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, HeartPulse } from 'lucide-react'
import { PublicHeader } from './PublicHeader'
import { Directory } from './Welcome'
import { Brand } from './Brand'
import dynamic from 'next/dynamic'
const Session = dynamic(() => import('./Session'), {
  loading: () => <p role="status">Loading sign in…</p>,
})

export default function Careway() {
  const params = useSearchParams()
  const { screen, appointments, doctor, specialty } = Object.fromEntries(
    params.entries(),
  )
  if (['patient', 'doctor', 'admin', 'register'].includes(screen)) {
    return (
      <Session
        key={screen}
        screen={screen}
        destination={appointments === '1' ? 1 : 0}
        doctorId={Number(doctor) || undefined}
        specialty={typeof specialty === 'string' ? specialty : ''}
      >
        <PublicHeader />
      </Session>
    )
  }

  return (
    <div className="welcome">
      <PublicHeader home />
      <main>
        <section className="hero">
          <div className="frame">
            <div className="hero-copy">
              <strong className="inline-flex items-center gap-2">
                <HeartPulse size={20} /> OUTPATIENT CARE
              </strong>
              <h1>
                Find your doctor.
                <br />
                <span>Book your visit.</span>
              </h1>
              <p>
                Choose a specialist, reserve your place in the queue and keep
                your visit records in one place.
              </p>
              <div className="flex items-center flex-wrap gap-5">
                <Link className="primary" href="/?screen=patient">
                  Find a doctor <ArrowRight size={19} />
                </Link>
                <Link href="/?screen=patient&appointments=1">
                  View my appointments
                </Link>
              </div>
            </div>
          </div>
          <Image
            src="/care.webp"
            alt="Doctor talking with a patient"
            width={1420}
            height={998}
            preload
            unoptimized
          />
        </section>
        <Directory />
      </main>
      <footer>
        <div className="frame flex flex-wrap items-center justify-between gap-5">
          <Brand />
          {['patient', 'doctor', 'admin'].map((role) => (
            <Link key={role} href={'/?screen=' + role}>
              {role[0].toUpperCase() + role.slice(1)} sign in
            </Link>
          ))}
          <small>© 2026 Careway</small>
        </div>
      </footer>
    </div>
  )
}
