-- Run standalone with autocommit enabled. Concurrent builds allow normal writes.
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_open_schedule_date ON doctor_daily_schedule (schedule_date, doctor_id) WHERE schedule_status = 'open';
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_slots_schedule_slot ON slots_book (schedule_id, slot_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_appointments_patient ON appointments (patient_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_appointments_schedule_slot ON appointments (schedule_id, slot_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_appointments_in_progress ON appointments (schedule_id) WHERE appointment_status = 'in_progress';
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_prescriptions_visit ON prescriptions (consultation_id, prescription_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_reports_visit ON medical_reports (consultation_id, report_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_available_slots ON slots_book (schedule_id) WHERE slot_status = 'available';
