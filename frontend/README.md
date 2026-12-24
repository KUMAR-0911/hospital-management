# Careway

Use Node.js 22 or newer. Start the Express server and PostgreSQL following [the backend guide](../backend/README.md). From this folder run

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [the portal](http://localhost:3000). By default the browser calls `http://localhost:5000/api/v1`. For a different server, put `NEXT_PUBLIC_API_URL` in `frontend/.env.local` before starting or building. Include the API version and omit the trailing slash. Use a browser-reachable HTTPS address when deploying. Keep database and JWT secrets in the backend.

Use `npm.cmd run build` for a production build and `npm.cmd start` to serve it.

## Client-side rendering

Next.js serves a static shell. The app loads Careway in the browser with server rendering disabled. The directory and all private data are fetched from the browser. No API connection is needed to build. Sign-in, booking, schedules, appointments and records load on demand. Only appointment screens load Socket.IO. The signed-in views share one doctor directory per session. React state owns the current visit, schedule and booking selections. The useData hook handles fetching and refreshes, and useAction prevents duplicate submissions.

## Using the portal

- Patients can register on the sign-in screen. An existing admin registers doctors. The backend provisions admins separately.
- The session is held in memory. Reloading, signing out or reaching the one-hour timeout requires a new login.
- Dates follow Asia/Kolkata. Doctors create a daily capacity. Admins can find open schedules by date and change capacity or cancel them when the backend allows it.
- Appointment and queue screens use Socket.IO over WebSocket. Allow WebSocket upgrades at `/socket.io/` on the API host. A change or reconnection refreshes the relevant data through REST. Doctors see patient IDs and should verify identity before starting a visit.
- Save prescriptions and PDF reports before completing the consultation. Completed visits are read-only.

## Data and design limits

The public directory uses active doctors from the API. Portraits use initials. The landing and account photos are WebP assets extracted from the supplied Careway PNG exports. The layouts use HTML, Tailwind CSS and React components.

The role-specific views are guarded by the in-memory session on the same Next.js route. Login returns an ID and role. Appointments omit patient names. Doctors see schedules from appointment history and any schedules they create during the current session. The schedule search endpoint accepts patients and admins. For a complete doctor calendar the backend would need to expose the signed-in doctor's schedules, including empty days. A current queue position appears only when a slot is in progress.
