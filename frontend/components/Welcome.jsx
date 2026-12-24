import Link from 'next/link'

import { useState } from 'react'
import { services } from '../services/api'
import { useData } from '../hooks/useData'
import { State } from './Common'
import { ArrowRight } from 'lucide-react'
import { DoctorAvatar, specialties, theme } from './DoctorAvatar'
const api = services()
export function Directory() {
  const directory = useData(api.doctors)
  const doctors = directory.data
  const [specialty, filter] = useState('')
  const [all, expand] = useState(false)
  const list = (doctors || []).filter(
    (d) =>
      !specialty || d.specialization.toLowerCase() === specialty.toLowerCase(),
  )
  return (
    <div className="frame">
      <h2 id="specialties">Browse by specialty</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-5">
        {specialties.map(([name, Icon]) => (
          <button
            key={name}
            style={theme(name).style}
            className="specialty"
            aria-pressed={specialty === name}
            onClick={() => {
              filter(specialty === name ? '' : name)
              expand(true)
              document
                .getElementById('doctors')
                .scrollIntoView({ block: 'nearest' })
            }}
          >
            <i>
              <Icon size={25} />
            </i>
            <span>{name}</span>
            <ArrowRight size={19} />
          </button>
        ))}
      </div>
      <div
        className="section-head flex items-center justify-between"
        id="doctors"
      >
        <h2>Meet our doctors</h2>
        <button
          className="quiet"
          onClick={() => {
            filter('')
            expand(specialty ? true : !all)
          }}
        >
          {all && !specialty ? 'Show fewer' : 'View all doctors'}{' '}
          <ArrowRight size={18} />
        </button>
      </div>
      <State query={directory} />
      {doctors && !list.length && (
        <p>No active doctors {specialty && 'in ' + specialty} available.</p>
      )}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {list.slice(0, all ? undefined : 4).map((d) => (
          <article key={d.doctor_id}>
            <DoctorAvatar doctor={d} large />
            <h3>{d.name}</h3>
            {d.specialization}
            <Link
              href={
                '/?' +
                new URLSearchParams({
                  screen: 'patient',
                  doctor: d.doctor_id,
                  specialty: d.specialization,
                })
              }
            >
              Check availability <ArrowRight size={17} />
            </Link>
          </article>
        ))}
      </div>
    </div>
  )
}
