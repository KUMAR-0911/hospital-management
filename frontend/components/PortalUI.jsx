import { CalendarDays, Folder, Search } from 'lucide-react'
import { DoctorAvatar } from './DoctorAvatar'
export function DoctorName({ doctor }) {
  return (
    <div className="doctor-name">
      <DoctorAvatar doctor={doctor} />
      <div>
        <h3>{doctor.name}</h3>
        {doctor.specialization}
      </div>
    </div>
  )
}

export function Empty({ title, children, icon = 'calendar' }) {
  const SymbolIcon =
    icon === 'records' ? Folder : icon === 'search' ? Search : CalendarDays
  return (
    <div className="empty">
      <SymbolIcon size={34} />
      <div>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  )
}
