'use client'
import dynamic from 'next/dynamic'

const Careway = dynamic(() => import('../components/Careway'), {
  ssr: false,
  loading: () => (
    <div
      aria-label="Loading Careway"
      role="status"
      className="frame skeleton motion-safe:animate-pulse"
    />
  ),
})
export default function Page() {
  return <Careway />
}
