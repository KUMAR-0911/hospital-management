BEGIN;
CREATE TABLE admins (
  admin_id serial PRIMARY KEY,
  name text NOT NULL,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  admin_status text DEFAULT 'active' NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE patients (
  patient_id serial PRIMARY KEY,
  name text NOT NULL,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  patient_status text DEFAULT 'active' NOT NULL
);
CREATE TABLE doctors (
  doctor_id serial PRIMARY KEY,
  name text NOT NULL,
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  specialization text NOT NULL,
  doctor_status text DEFAULT 'active' NOT NULL
);
CREATE TABLE doctor_daily_schedule (
  schedule_id serial PRIMARY KEY,
  doctor_id int NOT NULL REFERENCES doctors,
  schedule_date date NOT NULL,
  max_patients int NOT NULL CHECK(max_patients > 0),
  schedule_status text NOT NULL DEFAULT 'open' CHECK(schedule_status IN ('open','cancelled')),
  UNIQUE(doctor_id,schedule_date)
);
CREATE TABLE slots_book (
  schedule_id int REFERENCES doctor_daily_schedule,
  slot_id int CHECK(slot_id > 0),
  slot_status text NOT NULL DEFAULT 'AVAILABLE' CHECK(slot_status IN ('AVAILABLE','HELD','BOOKED')),
  held_by int REFERENCES patients(patient_id),
  held_until timestamptz,
  CONSTRAINT valid_hold CHECK (
    (slot_status='HELD' AND held_by IS NOT NULL AND held_until IS NOT NULL)
    OR (slot_status<>'HELD' AND held_by IS NULL AND held_until IS NULL)
  ),
  PRIMARY KEY(slot_id,schedule_id)
);
CREATE TABLE appointments (
  appointment_id serial PRIMARY KEY,
  patient_id int NOT NULL REFERENCES patients,
  schedule_id int NOT NULL,
  slot_id int NOT NULL,
  appointment_status text NOT NULL DEFAULT 'confirmed' CHECK(appointment_status IN ('confirmed','cancelled','in_progress','completed')),
  booked_at timestamptz DEFAULT now(),
  cancelled_at timestamptz,
  FOREIGN KEY(slot_id,schedule_id) REFERENCES slots_book
);
CREATE UNIQUE INDEX uq_slot_booking ON appointments(schedule_id,slot_id) WHERE appointment_status <> 'cancelled';
CREATE TABLE consultations (
  consultation_id serial PRIMARY KEY,
  appointment_id int UNIQUE NOT NULL REFERENCES appointments,
  symptoms text NOT NULL,
  diagnosis text,
  notes text,
  consultation_time timestamptz DEFAULT now()
);
CREATE TABLE prescriptions (
  prescription_id serial PRIMARY KEY,
  consultation_id int NOT NULL REFERENCES consultations,
  document text NOT NULL,
  issued_at timestamptz DEFAULT now()
);
CREATE TABLE medical_reports (
  report_id serial PRIMARY KEY,
  consultation_id int NOT NULL REFERENCES consultations,
  file_path text UNIQUE NOT NULL, -- Legacy unique key, not a filesystem location
  content bytea NOT NULL,
  uploaded_at timestamptz DEFAULT now()
);
CREATE TABLE audit_logs (
  log_id serial PRIMARY KEY,
  actor_id int NOT NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id int NOT NULL,
  changed_fields jsonb,
  reason text,
  request_id uuid NOT NULL,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX idx_open_schedule_date ON doctor_daily_schedule (schedule_date, doctor_id) WHERE schedule_status = 'open';
CREATE INDEX idx_slots_schedule_slot ON slots_book (schedule_id, slot_id);
CREATE INDEX idx_appointments_patient ON appointments (patient_id);
CREATE INDEX idx_appointments_schedule_slot ON appointments (schedule_id, slot_id);
CREATE INDEX idx_appointments_in_progress ON appointments (schedule_id) WHERE appointment_status = 'in_progress';
CREATE INDEX idx_prescriptions_visit ON prescriptions (consultation_id, prescription_id);
CREATE INDEX idx_reports_visit ON medical_reports (consultation_id, report_id);
CREATE UNIQUE INDEX uq_patient_hold ON slots_book(held_by) WHERE slot_status='HELD';
CREATE INDEX idx_hold_expiry ON slots_book(held_until) WHERE slot_status='HELD';
CREATE INDEX idx_available_slots ON slots_book (schedule_id) WHERE slot_status = 'AVAILABLE';
COMMIT;
