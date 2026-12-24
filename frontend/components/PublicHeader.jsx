import Link from 'next/link'
import { Brand } from './Brand'
export function PublicHeader({ home = false }) {
  return (
    <header className="public-head">
      <div className="frame flex items-center justify-between">
        <Link href="/" aria-label="Careway home">
          <Brand />
        </Link>
        <nav aria-label="Main">
          <Link aria-current={home ? 'page' : undefined} href="/">
            Home
          </Link>
          <Link href="/#specialties">Specialties</Link>
          <Link href="/#doctors">Our doctors</Link>
        </nav>
        <div className="flex items-center gap-5">
          <Link href="/?screen=patient">Sign in</Link>
          <Link className="primary" href="/?screen=register">
            Create account
          </Link>
        </div>
      </div>
    </header>
  )
}
