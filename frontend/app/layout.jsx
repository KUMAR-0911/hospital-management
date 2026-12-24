import { connection } from 'next/server'
import '@fontsource-variable/dm-sans'
import './globals.css'
import './welcome.css'
import './details.css'
export const metadata = {
  icons: { icon: '/heart.svg' },
  title: 'Careway | Care portal',
  description: 'Appointments, consultations and health records',
}
export default async function Layout({ children }) {
  await connection()
  // Read the container setting at runtime, bypassing Next's build-time substitution.
  const apiUrl = Reflect.get(process.env, 'NEXT_PUBLIC_API_URL') || process.env.NEXT_PUBLIC_API_URL
  return (
    <html lang="en" data-api-url={apiUrl}>
      <body>{children}</body>
    </html>
  )
}
