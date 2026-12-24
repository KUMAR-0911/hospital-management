import { Baby, Droplet, HeartPulse, Stethoscope } from 'lucide-react'

/** @type {[string,import('lucide-react').LucideIcon,string,string,string][]} */
export const specialties = [
  ['General medicine', Stethoscope, '#DFF7F2', '#B2ECE1', '#00695D'],
  ['Cardiology', HeartPulse, '#FFEBEE', '#FFCDD7', '#AC2947'],
  ['Dermatology', Droplet, '#F0EAFF', '#DFCEFF', '#6531AC'],
  ['Paediatrics', Baby, '#FFF0D9', '#FFDAA2', '#8E4D05'],
]
export function theme(name) {
  const [, Icon, background, bubble, color] = specialties.find(
    ([s]) => s.toLowerCase() === name.toLowerCase(),
  ) || [name, Stethoscope, '#E6F2FF', '#caddff', '#1855D8']
  return { Icon, style: { background, color, '--bubble': bubble } }
}
export function DoctorAvatar({ doctor, large = false }) {
  const words = doctor.name
    .replace(/^(?:dr\.?|doctor)\s+/i, '')
    .trim()
    .split(/\s+/)
  const initials = (
    words[0].charAt(0) + (words.length > 1 ? words.at(-1)[0] : '')
  ).toUpperCase()
  const { style, Icon } = theme(doctor.specialization)
  return (
    <span
      aria-hidden="true"
      className={large ? 'portrait big' : 'portrait'}
      style={style}
    >
      <b>{initials}</b>
      <i>
        <Icon size={large ? 19 : 13} />
      </i>
    </span>
  )
}
