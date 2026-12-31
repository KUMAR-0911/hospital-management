# Hospital backend

## Neon and deployment

The five-minute reservation migration was applied and verified on the configured Neon database (`neondb`, schema `public`) on 2026-12-31. **Skip both schema.sql and migrations/holds.sql on that database.** The previous API expects lowercase slot states and is incompatible with this schema.

- **Existing Neon database** ? Set the backend's `DATABASE_URL` to the Neon connection string, including its TLS settings. Keep the URL in backend secrets. For local development against Neon, follow steps 1 and 4 through 6 using the Neon URL. Local PostgreSQL and pgAdmin are optional.
- **Empty database** ? Run [schema.sql](schema.sql) once. It already includes reservations.
- **Another database on the previous schema** ? Follow the [upgrade instructions](#upgrade-from-the-previous-schema) before deploying.

Push both application changes to `main` together. The [backend workflow](../.github/workflows/backend.yml) and [frontend workflow](../.github/workflows/frontend.yml) build and smoke-test affected images independently. Azure deployment requires the corresponding GitHub variables `DEPLOY_BACKEND` and `DEPLOY_FRONTEND` set to `true`. Neither workflow applies SQL migrations.

Verify both Azure revisions before reopening booking. With a test patient and a designated test slot, reserve and release the slot, then refresh to check that it is available again.

## Local setup

The following instructions use Windows PowerShell, Node.js 22 or newer, PostgreSQL and pgAdmin 4. When using a local database, keep PostgreSQL running after closing pgAdmin.

## Start the server after the first setup

Open PowerShell in the hospital project folder.

```powershell
Set-Location .\backend
npm.cmd run dev
```

If the terminal is already in `backend`, run only the second command.
Expect `Server running on port 5000` with the default settings.
Keep this terminal open. Press Ctrl+C to stop. Use `npm.cmd start` to run without automatic restarts.

**First time here?** Complete steps 1 through 6 before using the shortcut above.

## 1. Install the backend dependencies

Open the hospital project folder in VS Code and select **Terminal > New Terminal**.
Run these commands in PowerShell. Keep this terminal in the backend folder for the remaining steps.

```powershell
Set-Location .\backend
node --version
npm.cmd --version
npm.cmd ci
```

## 2. Connect pgAdmin to local PostgreSQL

1. Open **pgAdmin 4** from the Windows Start menu.
2. Expand **Servers** in the left sidebar. If **PostgreSQL 18** is listed, double-click it and enter the PostgreSQL password you chose during installation. Skip registration if it connects.
3. If the local server is missing, right-click **Servers > Register > Server**. Enter these settings and click **Save**.

| Tab | Field | Local value |
|---|---|---|
| General | Name | Hospital Local |
| Connection | Host name/address | localhost |
| Connection | Port | 5432 |
| Connection | Maintenance database | postgres |
| Connection | Username | postgres |
| Connection | Password | Your PostgreSQL login password |

The server name is a label in pgAdmin. The pgAdmin master password, if requested, is separate from the PostgreSQL login password.
If you chose another PostgreSQL port or user during installation, use those values here and in step 4.

## 3. Create the hospital database and tables

1. Expand your connected server. Right-click **Databases > Create > Database**.
2. Enter `hospital` as the database name. Use your PostgreSQL login as the owner and click **Save**.
3. Right-click **hospital** and select **Query Tool**. Check that the connection shows `hospital` before running SQL.
4. In the Query Tool, click the folder icon to open [schema.sql](schema.sql) from the backend folder. You can also paste the entire file into the editor.
5. Run the entire script with **Execute Script** (F5). Check the Messages panel for errors.
6. Expand **hospital > Schemas > public**, right-click **Tables** and select **Refresh**. You should see 10 tables.

Run the schema only once on an empty database. If `hospital` already exists, check its tables first. Keep existing data intact.
The current project has no `src/setup.js`, so use the Query Tool for this step.

To verify the selected database and table count, open a fresh Query Tool tab for **hospital** and run

```sql
SELECT current_database(), count(*) AS table_count
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
```

## 4. Configure backend/.env

Run these commands from the backend terminal. The first preserves an existing file. The second prints a new random JWT secret for the initial setup.

```powershell
if (-not (Test-Path .env)) { New-Item -ItemType File -Path .env }
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Open `backend/.env` in VS Code. The example below uses local PostgreSQL. For Neon, keep the Neon URL in place of the localhost example.

```dotenv
PORT=5000
DATABASE_URL=postgresql://postgres:YOUR_POSTGRES_PASSWORD@localhost:5432/hospital
JWT_SECRET=PASTE_GENERATED_SECRET_HERE
```

- For local PostgreSQL, use the credentials from step 2 in DATABASE_URL. Encode special characters in the URL password, for example `@` becomes `%40` and `#` becomes `%23`. Enter the original password in pgAdmin.
- JWT_SECRET must contain at least 32 characters. Keep the generated value across restarts.
- Keep credentials in `.env` only. Never commit it or paste secrets into screenshots.

## 5. Start Express

```powershell
npm.cmd run dev
```

Restart the server after changing `.env`. Port 5000 is for the API and port 5432 is for PostgreSQL.

## 6. Verify the API and database connection

Open [GET /api/v1/doctors](http://localhost:5000/api/v1/doctors) in your browser or Postman.
This public endpoint queries PostgreSQL. A new database should return **200 OK** and `[]` until you add doctors.

To check the admin login in Postman, send **POST** to `http://localhost:5000/api/v1/auth/login`.
Select **Body > raw > JSON** and enter the credentials of an existing admin. A fresh database has no admin account. Skip this login and step 7 until an admin account is available.

```json
{
  "email": "admin@example.com",
  "password": "YOUR_ACTUAL_ADMIN_PASSWORD",
  "role": "admin"
}
```

Expect **200 OK** with a token, ID and role. See [API.md](API.md) for the remaining endpoints and Postman examples.

## 7. Register a doctor as an admin

Only an active admin can register a doctor. Public registration at `POST /api/v1/auth/register` creates patients only.

1. Log in as an admin using step 6. Copy the returned `token`.
2. In Postman, create a **POST** request to `http://localhost:5000/api/v1/doctors`.
3. Under **Authorization > Bearer Token**, paste just the token. Postman adds the `Bearer` prefix.
4. Choose **Body > raw > JSON** and send the example below with a new email and a private password.
   Use at least 10 characters and at most 72 UTF-8 bytes for the password.

```json
{
  "name": "Dr Meera Rao",
  "email": "meera.rao@example.com",
  "password": "REPLACE_WITH_A_PRIVATE_PASSWORD",
  "specialization": "Cardiology"
}
```

Expect **201 Created**. The generated ID will vary.

```json
{
  "doctor_id": 1,
  "name": "Dr Meera Rao",
  "email": "meera.rao@example.com",
  "specialization": "Cardiology"
}
```

Use `GET /api/v1/doctors` to verify the new entry. The doctor can now log in at
`POST /api/v1/auth/login` with the registered email, password and `"role": "doctor"`.
Registration creates the account only. To appear in a day's scheduled doctor list, the doctor or an admin must create a schedule using `POST /api/v1/schedules`.

| Response | What to check |
|---|---|
| 400 | Check all four fields and the password length. |
| 401 | Log in again and use the new token. |
| 403 | Use an active admin account. Patient and doctor tokens cannot register doctors. |
| 409 | A doctor already has this email. Check the existing account before retrying. |

## Scheduled doctors and confirmed bookings

### Upgrade from the previous schema

Back up the database and stop all API writers. From backend, run once against the existing database using your PostgreSQL credentials.

```powershell
psql -v ON_ERROR_STOP=1 -d hospital -f migrations/holds.sql
```

The migration expects the previous schema.sql constraints and confirmed appointment model. It takes an exclusive table lock and rewrites slot rows. Allow maintenance time and disk space. Lock acquisition times out after five seconds. A failure rolls back the migration. Resolve the reported issue before retrying. Verify counts and appointment histories before starting the new API and UI together. To revert after commit, restore the backup before resuming writes. Fresh installations use schema.sql alone.

slots_book retains its composite key. AVAILABLE and BOOKED have null metadata. HELD requires held_by (patients foreign key) and held_until (timestamptz). uq_patient_hold allows one HELD row per patient, including expired rows until switched or reclaimed. idx_hold_expiry supports cleanup on startup and every 30 seconds. uq_slot_booking protects non-cancelled appointments. In-progress and completed slots become BOOKED with progress retained on appointments.

Sign in as a patient or admin. In Postman use GET with `Authorization: Bearer <token>`.
Replace YYYY-MM-DD with today or a future date in Asia/Kolkata.

```http
GET /api/v1/schedules/doctors?date=YYYY-MM-DD
GET /api/v1/schedules/doctors?date=YYYY-MM-DD&specialization=Cardiology
```

Only `date` is required. A date-only search lists all active doctors with open schedules that day.
Optionally filter by `specialization`. It matches the full specialty name regardless of case.
Each result includes doctor_id, name, specialization, schedule_id, schedule_date and available_slots.
Fully booked doctors appear with zero available slots. Past schedule searches and slot lists return an empty array.

Use the schedule ID from the doctor search. For schedule 1, request
`GET /api/v1/schedules/1/slots`. Past or cancelled schedules return an empty list.
All slot reads require authentication. Each row has slot_id, slot_status, server_time and held_until (null except for the current patient's active reservation). Expired reservations count as AVAILABLE immediately.

1. Send `POST /api/v1/holds` with a patient token and `{"schedule_id":1,"slot_id":2}`. HTTP 200 returns both IDs, server_time and held_until. A retry on an active hold keeps its original expiry. A successful switch replaces the previous hold in one transaction. A conflict rolls back the switch.
2. Copy both IDs and the exact six-digit fractional UTC held_until string into the next request. Omit server_time. Use `DELETE /api/v1/holds` with that JSON body to release (204), or `POST /api/v1/appointments` to confirm (201 with the confirmed appointment). Confirmation also accepts an optional matching ISO date. The conditional update and appointment insert commit together.
3. On 409 reload availability and appointment history before retrying. A stale release or repeated confirmation cannot alter a replacement reservation. Invalid bodies return 400. Hold and confirm share 30 attempts per authenticated patient per minute per API process (429). The database enforces ownership and uniqueness across processes.
4. `GET /api/v1/appointments` returns only the caller's visits. For patients with confirmed visits today, current_slot is the first slot in progress or null and earlier_waiting counts earlier confirmed slots. Other patients' identities are omitted.

For integration testing set TEST_DATABASE_URL to a local PostgreSQL test database with permission to create schemas. From backend run `node --test holds.test.js`. The test uses a random schema and starts two local servers.

Only the patient who booked can cancel a confirmed appointment for today or later. Send PATCH /api/v1/appointments/:id/cancel without a body.
A 204 response means the slot is available again. Past appointments and medical records remain readable by their participants.

## API endpoints

The server exposes 17 endpoints. Use the HTTP method shown and append the full path to `http://localhost:5000`.
For example, open [http://localhost:5000/api/v1/doctors](http://localhost:5000/api/v1/doctors) in a browser.
Opening `http://localhost:5000/` returns **404** because the app has no homepage.
The browser address bar sends GET requests. Use Postman for POST and PATCH.

For protected endpoints, select **Authorization > Bearer Token** in Postman and paste the token from login.
### Connection lifetime

Registration and doctor creation hash passwords before borrowing an insert connection. Login reads the stored hash with pool.query, which releases its connection before bcrypt.compare and JWT signing. The request log lists checkout count and cumulative hold time separately from pool wait time. Hold time overlaps the individual query steps.

### PDF storage

Report uploads accept one PDF under the multipart field `file`, up to 5 MiB. Node streams 256 KiB blocks to a PostgreSQL temporary table, then PostgreSQL combines the blocks into `medical_reports.content` (BYTEA) in one transaction. The database role needs TEMP permission. The initial authorization query releases its connection before reading the upload. The transaction borrows a connection on the first validated block and retains it through commit or rollback. Multipart input times out after 60 seconds. Downloads read 256 KiB slices from PostgreSQL. No local PDF directory is required.

For an older installation with disk-backed reports, pause writes and run `node src/migrate-reports.js` from the backend directory with the original uploads/reports folder available before switching versions. This fills only empty content columns and verifies SHA-256 before and after each commit. It leaves the source files in place for verification. New installations need no migration.

### Requests

Send request fields as JSON except for PDF uploads. Replace `:id` with the ID of the resource immediately before it.
For example, `/api/v1/consultations/7/reports/3` downloads report 3 from consultation 7.

| Method | Full path | Access | Request or result |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Public | Create a patient with `name`, `email`, `password` |
| POST | `/api/v1/auth/login` | Public | Send `email`, `password`, `role` (patient, doctor or admin) to get a token |
| POST | `/api/v1/doctors` | Admin | `name`, `email`, `password`, `specialization` |
| GET | `/api/v1/doctors` | Public | List active doctors|
| POST | `/api/v1/schedules` | Admin or doctor | Send `schedule_date` (YYYY-MM-DD) and `max_patients` (1–1000). Admins must include `doctor_id`. Doctors can only create their own schedules and may omit it. |
| GET | `/api/v1/schedules/doctors` | Patient or admin | Lists all doctors scheduled on the specified day. **Required** `date` (YYYY-MM-DD). **Optional** `specialization`. |
| GET | `/api/v1/schedules/:schedule_id/slots` | Authenticated | Required `schedule_id` in the path |
| PATCH | `/api/v1/schedules/:id` | Admin | Send either `max_patients` or `{"schedule_status":"cancelled"}` |
| POST | `/api/v1/holds` | Patient | Reserve schedule_id and slot_id |
| DELETE | `/api/v1/holds` | Patient | Release using both IDs and held_until |
| POST | `/api/v1/appointments` | Patient | Confirm using both IDs and held_until |
| GET | `/api/v1/appointments` | Patient or doctor | View own appointment history |
| PATCH | `/api/v1/appointments/:id/cancel` | Patient who booked | Cancel a confirmed appointment for today or later |

| POST | `/api/v1/appointments/:id/consultations` | Assigned doctor | Send `symptoms` to start today's confirmed appointment |
| GET | `/api/v1/consultations/:id` | Assigned doctor or patient | Get consultation details, prescriptions and report IDs |
| PATCH | `/api/v1/consultations/:id/complete` | Assigned doctor | Send `diagnosis` and `notes` to complete the visit |
| POST | `/api/v1/consultations/:id/prescriptions` | Assigned doctor | Send `document` as text during the visit |
| POST | `/api/v1/consultations/:id/reports` | Assigned doctor | Use form-data with one PDF in `file` (up to 5 MiB) during the visit |
| GET | `/api/v1/consultations/:id/reports/:report` | Assigned doctor or patient | Download the PDF using its report ID |

See [Postman examples](API.md) for request bodies and expected responses.

## Troubleshooting

| Symptom | What to check |
|---|---|
| npm cannot find package.json | Run `Get-Location` and confirm the terminal is in the backend folder. |
| PostgreSQL connection refused | Open `services.msc` and start the PostgreSQL service if stopped. Verify the host and port in pgAdmin. |
| Password authentication failed | Test the PostgreSQL login in pgAdmin and check URL encoding in DATABASE_URL. |
| Missing DATABASE_URL or JWT_SECRET | Confirm the file is named `backend/.env`, save it and restart Express. |
| Relation does not exist | Compare the database in DATABASE_URL with the Query Tool connection used in step 3. |
| EADDRINUSE | Stop the other server with Ctrl+C or change PORT and update the URL in Postman. |
| Cannot GET / | Open `/api/v1/doctors` to test the backend. There is no homepage route. |

<details>
<summary>Database design, ER diagram, normalization and indexes</summary>


The latest ten-table specification supersedes the earlier nine-table draft. This review covers the supplied design. No database connection, schema modification or test was performed.

## Relationships

```mermaid
erDiagram
    doctors ||--o{ doctor_daily_schedule : owns
    doctor_daily_schedule ||--|{ slots_book : generates
    slots_book ||--o{ appointments : "slot_id plus schedule_id"
    patients ||--o{ appointments : books
    appointments ||--o| consultations : starts
    consultations ||--o{ prescriptions : produces
    consultations ||--o{ medical_reports : receives
    admins {
        bigint admin_id PK
        varchar email UK
    }
    doctors {
        bigint doctor_id PK
        varchar email UK
    }
    patients {
        bigint patient_id PK
        varchar email UK
    }
    doctor_daily_schedule {
        bigint schedule_id PK
        bigint doctor_id FK
        date schedule_date
    }
    slots_book {
        int slot_id PK
        bigint schedule_id PK, FK
        varchar slot_status
        int held_by FK
        timestamptz held_until
    }
    appointments {
        bigint appointment_id PK
        int slot_id FK
        bigint schedule_id FK
        bigint patient_id FK
    }
    consultations {
        bigint consultation_id PK
        bigint appointment_id FK, UK
    }
    prescriptions {
        bigint prescription_id PK
        bigint consultation_id FK
    }
    medical_reports {
        bigint report_id PK
        bigint consultation_id FK
        text file_path UK
        bytea content
    }
    audit_logs {
        bigint log_id PK
        bigint actor_id
        varchar actor_role
        uuid request_id
    }
```

Each FK references its parent's matching PK with ON DELETE RESTRICT. A doctor can own many dates, with unique (doctor_id, schedule_date). Each schedule generates slots 1 through max_patients in one transaction. The diagram shows the intended minimum of one slot. The FK alone permits zero.

The two appointment slot columns form one composite FK to slots_book(slot_id, schedule_id). A slot can have many historical appointments. The partial unique index excludes cancelled records and protects all other states. Each appointment has one patient. Doctors and patients are therefore many-to-many through bookings. A unique appointment_id in consultations allows at most one visit per appointment. A visit can have many separate prescriptions and reports.

Admins manage records by authorization. No creator FK is specified. Audit actors are logical references to one of three tables. An ordinary FK cannot select its target by actor_role. Derive the pair from an authenticated, active account and insert audit entries in the same transaction as changes. A future shared identities table could provide one enforceable actor FK. No additional table is proposed for immediate implementation.

## Functional dependencies

Each key listed independently determines the entire row. The first key is primary. The final column explains the non-key facts and any dependency assumptions.

| Table | Candidate keys | Dependent facts |
|---|---|---|
| doctors | doctor_id or email | Name, hash, specialization and status belong to the account. Specialization does not determine status. |
| patients | patient_id or email | Name, hash and status belong to the patient. Names can repeat. |
| admins | admin_id or email | Name, hash, status and creation instant belong to the admin. |
| doctor_daily_schedule | schedule_id or (doctor_id, schedule_date) | Capacity and status depend on the full doctor/day pair. Neither component fixes them. |
| slots_book | (slot_id, schedule_id) | Status depends on both parts. Local slot numbers repeat and slots within a schedule can differ. |
| appointments | appointment_id | Slot pair, patient, state and timestamps describe a booking. State constrains timestamp presence without determining the instant. |
| consultations | consultation_id or appointment_id | Symptoms, diagnosis, notes and consultation time describe one visit. |
| prescriptions | prescription_id | Consultation, document and issue time describe one prescription. A visit can produce several. |
| medical_reports | report_id or file_path | The legacy file_path column holds a unique identifier. The content column holds the PDF. |
| audit_logs | log_id | Actor pair, action, entity pair, changed fields, reason, request and time describe one event. A request can generate several events. |

**1NF.** Each table has a key and one value per attribute under the stated semantics. Treat a prescription as one document and changed_fields as one opaque JSONB event value. If individual changes or medicines need relational queries, review separate child tables first. Strict atomicity depends on this interpretation.

**2NF.** The two composite candidate keys are examined above. All other candidates have a single attribute, so no partial dependency exists. Conditional slot uniqueness does not make the pair a candidate key across all appointments.

**3NF.** Under the stated rules, no non-key determinant fixes another non-prime attribute within these tables. In particular schedule_id determines doctor_id, so including doctor_id in appointments would introduce a transitive dependency. Derive visit participants through the booking. Treat request_id as a correlation value. If one request necessarily fixes one actor across multiple audit rows, request_id → actor pair introduces a potential 3NF exception. Preserve the requested audit snapshot pending that decision.

## Constraints and transaction proposals

- Normalize and trim emails consistently before registration and login. UNIQUE alone is case sensitive. Consider a canonical-form CHECK per account table. Addresses can repeat across roles. Select a login context, verify the account and issue only its authenticated role. Only admins can register doctors.
- Keep positive capacities and slot numbers. Generate slots with generate_series. Lock the schedule with FOR NO KEY UPDATE for resize, append higher numbers on growth and reject shrinking past any historical appointment. Freeze owner and date to preserve medical history. Reject schedule cancellation while confirmed or in-progress visits remain.
- Use one pooled client per transaction. Lock doctor, schedule, slot and appointment in that order where applicable. Use FOR SHARE on stable parents during booking and claim the slot with a conditional UPDATE. Check active accounts, open schedule and hospital-local date. At READ COMMITTED a competing writer waits and rechecks availability after the first commits. Return 409 for an occupied slot. Roll back failed writes, release the client in finally.
- Keep confirmed, in_progress and completed slots BOOKED. Only confirmed may become cancelled, with cancelled_at at or after booked_at and slot returned to available. Reject terminal edits. CHECK constraints validate individual rows. They cannot enforce this cross-table agreement.
- Serialize consultation starts with pg_advisory_xact_lock(17001, doctor_id) in a separate statement at READ COMMITTED before checking all that doctor's schedules for an in-progress appointment. All start paths must cooperate. A per-schedule unique index alone misses overlaps across dates. Create the consultation and update the appointment atomically. Require diagnosis and notes before completion.
- Restrict runtime audit privileges to INSERT and authorized SELECT. Deny modification and truncation. Keep credentials, clinical content and raw request bodies out of metadata and free-text reasons. Record failed anonymous logins in operational logs because no authenticated actor exists.
- Freeze finalized clinical records. Before enabling corrections, approve a separate protected append-only revision store with record identity, version, previous and corrected content, actor, mandatory reason and timestamp. Limit access separately from operational admins and write revisions atomically. No revision table or correction endpoint has been added.

## Query indexes and verification

New installations use schema.sql. For existing databases run migrations/query-indexes.sql once in autocommit mode, with each statement separate. The concurrent builds allow normal writes. Verify indisvalid and indisready in pg_index. Keep the partial unique booking constraint and the existing doctor/date and consultation/appointment unique keys.

| Access pattern | Index |
|---|---|
| Calendar for an open date | idx_open_schedule_date |
| All slots in queue order | idx_slots_schedule_slot |
| Count free slots, including zero on a full schedule | idx_available_slots |
| Patient visits | idx_appointments_patient |
| Doctor visits, schedule capacity checks including cancelled history, queue counts | idx_appointments_schedule_slot |
| Check for an ongoing visit | idx_appointments_in_progress |
| Ordered prescription and report metadata | idx_prescriptions_visit, idx_reports_visit |

The schedule directory returns max_patients and available_slots together. Admin capacity indicators use these values without fetching individual queues. The visit summary uses two independent aggregates so a visit with multiple prescriptions and reports cannot multiply rows. Report contents are read only for downloads. Concurrent prescription and report inserts use shared appointment locks, which still block completion until commit.

EXPLAIN (ANALYZE, BUFFERS) on temporary tables with 10,000 schedules, 200,000 slots and 100,000 appointments showed the following local buffer accesses. These synthetic measurements describe the tested data distribution. Real results depend on table statistics and selectivity.

| Query | Before | After |
|---|---:|---:|
| Patient history | 894 | 72 |
| Check for history above the new slot limit | 834 | 2 |
| Prescription lookup | 637 | 3 |
| Report metadata lookup | 736 | 3 |

The calendar plan scanned only the small doctors table sequentially. It used indexed probes for schedules and availability. This can touch more cached buffers than a broad scan. Recheck the tradeoff after major changes in daily volume. The extra indexes add write and storage costs. Appointment history remains unpaginated to preserve the existing API.

</details>
dactor2@example.com
dactor@example.com

## Remote request logging

Run npm ci and npm start from backend, with one Node primary per host. It starts two workers. Set NODE_ENV=production, OTEL_SERVICE_NAME=hospital-api and APPLICATIONINSIGHTS_CONNECTION_STRING in the host environment alongside the existing database and JWT settings. Use the full connection string from the Application Insights resource for regional endpoints. Keep .env out of Git.

Workers batch request summaries in memory. Status 0 indicates an interrupted response. Offline disk storage is disabled, so an extended outage can lose logs. In Application Insights Logs, run

```kusto
traces
| where timestamp > ago(30m) and message == "HTTP request"
| project timestamp, cloud_RoleInstance, customDimensions
| order by timestamp desc
```
