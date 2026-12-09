-- Phase 4: Card Grading Tables

CREATE TABLE IF NOT EXISTS grading_submissions (
  id TEXT PRIMARY KEY,
  submission_no TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id),
  contact_name TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  contact_email TEXT,
  shipping_address TEXT NOT NULL,
  shipping_province TEXT NOT NULL DEFAULT '',
  shipping_district TEXT NOT NULL DEFAULT '',
  shipping_ward TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT',
  prev_status TEXT,
  service_fee INTEGER,
  fee_paid INTEGER NOT NULL DEFAULT 0,
  fee_paid_at INTEGER,
  assigned_to TEXT REFERENCES users(id),
  tracking_code TEXT,
  notes TEXT,
  customer_note TEXT,
  reject_reason TEXT,
  sla_deadline INTEGER,
  submitted_at INTEGER,
  received_at INTEGER,
  completed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER,
  deleted_at INTEGER,
  created_by TEXT REFERENCES users(id),
  updated_by TEXT REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS gs_user_id_idx ON grading_submissions(user_id);
CREATE INDEX IF NOT EXISTS gs_status_idx ON grading_submissions(status);
CREATE INDEX IF NOT EXISTS gs_assigned_to_idx ON grading_submissions(assigned_to);

CREATE TABLE IF NOT EXISTS grading_items (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES grading_submissions(id) ON DELETE CASCADE,
  card_name TEXT NOT NULL,
  set_name TEXT NOT NULL,
  card_number TEXT,
  language TEXT NOT NULL DEFAULT 'Japanese',
  year TEXT,
  rarity TEXT,
  condition_notes TEXT,
  front_image_key TEXT,
  back_image_key TEXT,
  item_grade TEXT,
  grade_details TEXT,
  cert_number TEXT UNIQUE,
  card_record_id TEXT REFERENCES cards(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS gi_submission_id_idx ON grading_items(submission_id);

CREATE TABLE IF NOT EXISTS grading_events (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES grading_submissions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  payload TEXT,
  actor_id TEXT REFERENCES users(id),
  actor_role TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ge_submission_id_idx ON grading_events(submission_id);
