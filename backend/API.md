# Hospital REST API

[Follow the local PostgreSQL and server setup guide](README.md) before testing.
Use http://localhost:5000/api/v1 as the base URL in Postman. Send JSON unless marked multipart.
For protected routes, use the login token as a Bearer token. Tokens expire after one hour.

## Module 1 - Authentication in Postman

Choose No Auth and set Content-Type to application/json for both requests.
Use a new email each time you register.

### POST http://localhost:5000/api/v1/auth/register

```json
{"name":"Ravi","email":"ravi@example.com","password":"SamplePass123!"}
```

Expected 201 Created (IDs vary)

```json
{"patient_id":1,"name":"Ravi","email":"ravi@example.com"}
```

Only patients can register. Adding role returns 400. Duplicate email returns 409.

### POST http://localhost:5000/api/v1/auth/login

```json
{"email":"ravi@example.com","password":"SamplePass123!","role":"patient"}
```

Expected 200 OK

```json
{"token":"<JWT>","role":"patient","id":1}
```

For doctor or admin login, use the matching role and existing credentials.
Wrong credentials or inactive accounts return 401. Use the token in Postman's Bearer Token field on protected routes.
An invalid token returns 401. An account deactivated after login receives 403 on protected requests.

## Routes

| Method and path | Access | Request fields |
|---|---|---|
| POST /auth/register | Public, creates patient | name, email, password |
| POST /auth/login | Public | email, password, role (patient, doctor or admin) |
| POST /doctors | Admin | name, email, password, specialization |
| GET /doctors | Public | None |
| POST /schedules | Admin or doctor | schedule_date (YYYY-MM-DD), max_patients (1 to 1000). Admins must include doctor_id. Doctors may omit it and can only create their own schedules. |
| PATCH /schedules/:id | Admin | max_patients or schedule_status set to cancelled |
| GET /schedules/doctors | Patient or admin | Required date (YYYY-MM-DD), optional specialization and doctor_id. See [examples and migration](README.md#scheduled-doctors-and-confirmed-bookings) |
| GET /schedules/:schedule_id/slots | Public | Required `schedule_id` in the path |
| POST /appointments | Patient | `schedule_id` and `slot_id` |
| GET /appointments | Patient or doctor | Own history only |
| PATCH /appointments/:id/cancel | Patient owner | Confirmed appointments today or later. No body required |
| POST /appointments/:id/consultations | Assigned doctor | symptoms |
| POST /consultations/:id/prescriptions | Assigned doctor | document (text) |
| POST /consultations/:id/reports | Assigned doctor | multipart file field named file, PDF up to 5 MiB |
| PATCH /consultations/:id/complete | Assigned doctor | diagnosis, notes |
| GET /consultations/:id | Assigned doctor or patient | Includes prescriptions and report IDs |
| GET /consultations/:id/reports/:report | Assigned doctor or patient | Use report ID for :report |

Use `GET /schedules/doctors?date=2030-06-15` to list scheduled doctors across all specialties.
Choose a returned schedule_id. For example, check
`GET /schedules/1/slots` and book an available slot with POST /appointments and
`{"schedule_id":1,"slot_id":2}`. Bookings are confirmed immediately. An unknown schedule returns 404. A competing booking returns 409. Cancellation frees the slot.
Doctors can start one consultation at a time on the scheduled day in Asia/Kolkata.
Add reports and prescriptions before completion. Completed visits are read-only.

## Development limits

Use synthetic data. New reports stream to private disk storage in backend/uploads/reports. Older database reports remain downloadable. Uploads check the size, MIME type, PDF header and end marker.
Before handling real records, review access and audit requirements, restrict CORS, configure TLS,
scan uploaded files and set up backups. The database design notes include future proposals.
## Test consultations in Postman

Set the Postman variable `baseUrl` to `http://localhost:5000/api/v1`.
Log in separately as the assigned doctor and the patient using POST `{{baseUrl}}/auth/login`.
Save each response's token as `doctorToken` or `patientToken`. Use synthetic records.

For every request choose Authorization > Bearer Token and enter `{{doctorToken}}`.
This sends `Authorization: Bearer {{doctorToken}}`. For the two GET requests you can also use
`Authorization: Bearer {{patientToken}}`. Use Body > raw > JSON for JSON requests.
Postman sets `Content-Type: application/json` automatically.

### 1. Start a visit

POST `{{baseUrl}}/appointments/{{appointmentId}}/consultations`

Choose a confirmed appointment assigned to this doctor for today in Asia/Kolkata.
Use GET `{{baseUrl}}/appointments` with the doctor token to find its appointment_id.

```json
{"symptoms":"Dry cough for two days"}
```

Expect 201. Save the returned consultation_id as `consultationId` for the remaining steps.

### 2. Add a prescription

POST `{{baseUrl}}/consultations/{{consultationId}}/prescriptions`

```json
{"document":"Sample prescription for testing"}
```

Expect 201 with the saved prescription and its prescription_id.

### 3. Upload a report

POST `{{baseUrl}}/consultations/{{consultationId}}/reports`

Choose Body > form-data. Add one key named `file`, select type File and choose a PDF up to 5 MiB.
Let Postman set the multipart Content-Type and boundary. Expect 201 and save report_id as `reportId`.

### 4. Read the consultation

GET `{{baseUrl}}/consultations/{{consultationId}}`

No body. Expect 200 with consultation details, prescriptions and reports containing report_id and uploaded_at.

### 5. Download the report

GET `{{baseUrl}}/consultations/{{consultationId}}/reports/{{reportId}}`

No body. Use Send and Download. Expect 200 with a PDF attachment named report.pdf.

### 6. Complete the visit

PATCH `{{baseUrl}}/consultations/{{consultationId}}/complete`

```json
{"diagnosis":"Sample diagnosis","notes":"Test visit complete"}
```

Expect 204 with an empty body. Both the appointment and slot are completed.
Repeat step 4 to verify the status. Further prescription or report writes return 409.
