BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE slots_book
  DROP CONSTRAINT slots_book_slot_status_check,
  ALTER COLUMN slot_status SET DEFAULT 'AVAILABLE',
  ADD COLUMN held_by int REFERENCES patients(patient_id),
  ADD COLUMN held_until timestamptz;
UPDATE slots_book SET slot_status = CASE
  WHEN slot_status='available' THEN 'AVAILABLE'
  WHEN slot_status IN ('booked','in_progress','completed') THEN 'BOOKED'
  ELSE slot_status END;
ALTER TABLE slots_book
  ADD CONSTRAINT slots_book_slot_status_check CHECK(slot_status IN ('AVAILABLE','HELD','BOOKED')),
  ADD CONSTRAINT valid_hold CHECK (
    (slot_status='HELD' AND held_by IS NOT NULL AND held_until IS NOT NULL)
    OR (slot_status<>'HELD' AND held_by IS NULL AND held_until IS NULL)
  );
DROP INDEX IF EXISTS idx_available_slots;
CREATE UNIQUE INDEX uq_patient_hold ON slots_book(held_by) WHERE slot_status='HELD';
CREATE INDEX idx_hold_expiry ON slots_book(held_until) WHERE slot_status='HELD';
CREATE INDEX idx_available_slots ON slots_book (schedule_id) WHERE slot_status = 'AVAILABLE';
CREATE UNIQUE INDEX IF NOT EXISTS uq_slot_booking ON appointments(schedule_id,slot_id) WHERE appointment_status <> 'cancelled';
COMMIT;
