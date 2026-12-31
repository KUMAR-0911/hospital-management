# Careway

Use Node.js 22 or newer. Start the Express server and PostgreSQL following [the backend guide](../backend/README.md). From this folder run

```powershell
npm.cmd ci
npm.cmd run dev
```

Set `NEXT_PUBLIC_API_URL` in the frontend container environment to the deployed HTTPS backend URL ending in `/api/v1`. Set `CORS_ORIGIN` in the backend to the frontend HTTPS origin without a trailing slash. Keep database and JWT secrets in the backend.

Use `npm.cmd run build` for a production build and `npm.cmd start` to serve it.

## Deploying with Neon

The portal uses the Express API for every database operation. Keep the Neon connection string exclusively on the backend. The reservation UI requires the matching API version. See [Neon and deployment](../backend/README.md#neon-and-deployment) for migration status and deployment requirements.

After deployment, open a test schedule and select an available slot. Check that the countdown starts near five minutes and that **Release reservation** makes the slot available again. On **My appointments**, use **Refresh** to check the last successful update time.

## Client-side rendering

Next.js serves a static shell. The app loads Careway in the browser with server rendering disabled. The directory and all private data are fetched from the browser. No API connection is needed to build. Sign-in, booking, schedules, appointments and records load on demand. The signed-in views share one doctor directory per session. React state owns the current visit, schedule and booking selections. The useData hook handles fetching and refreshes, and useAction prevents duplicate submissions.

## Using the portal

- Patients can register on the sign-in screen. An existing admin registers doctors. The backend provisions admins separately.
- The session is held in memory. Reloading, signing out or reaching the one-hour timeout requires a new login.
- Dates follow Asia/Kolkata. Doctors create a daily capacity. Admins can find open schedules by date and change capacity or cancel them when the backend allows it.
- Appointment queues fetch immediately and every four minutes while visible. Refresh also runs on returning to an active queue. Patients with no confirmed or ongoing appointments stop polling. Doctors continue polling for new bookings. A failed request leaves the last successful result and timestamp visible. Use Refresh for an immediate check. Visit records also have a manual refresh.
- Selecting a slot reserves it for five minutes. Reopen the schedule to recover your countdown. Switching slots releases your previous reservation on success. Closing the page leaves the reservation to expire. Run `node --test hooks/queue.test.mjs` from frontend to test polling.
- Save prescriptions and PDF reports before completing the consultation. Completed visits are read-only.

## Data and design limits

The public directory uses active doctors from the API. Portraits use initials. The landing and account photos are WebP assets extracted from the supplied Careway PNG exports. The layouts use HTML, Tailwind CSS and React components.

The role-specific views are guarded by the in-memory session on the same Next.js route. Login returns an ID and role. Appointments omit patient names. Doctors see schedules from appointment history and any schedules they create during the current session. The schedule search endpoint accepts patients and admins. For a complete doctor calendar the backend would need to expose the signed-in doctor's schedules, including empty days. A current queue position appears only when a slot is in progress.
