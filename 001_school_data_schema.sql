-- MalamAI multi-school foundation (PostgreSQL)
-- Draft migration: review and run only after provisioning a PostgreSQL database.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_code text NOT NULL UNIQUE,
  official_name text NOT NULL,
  country_code char(2) NOT NULL,
  region text,
  district text,
  town text,
  timezone text NOT NULL DEFAULT 'UTC',
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','archived'))
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  full_name text NOT NULL,
  account_status text NOT NULL DEFAULT 'pending' CHECK (account_status IN ('pending','active','locked','disabled')),
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE IF NOT EXISTS school_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('HeadTeacher','Teacher','Parent','Pupil','Supervisor')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, user_id)
);
CREATE INDEX IF NOT EXISTS memberships_user_idx ON school_memberships(user_id, status);

CREATE TABLE IF NOT EXISTS classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name text NOT NULL,
  academic_year text,
  UNIQUE (school_id, name, academic_year)
);

CREATE TABLE IF NOT EXISTS pupils (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  class_id uuid REFERENCES classes(id) ON DELETE SET NULL,
  pupil_ref text NOT NULL,
  display_name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','transferred','graduated','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, pupil_ref),
  UNIQUE (school_id, id)
);

CREATE TABLE IF NOT EXISTS parent_child_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  parent_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pupil_id uuid NOT NULL,
  relationship text NOT NULL CHECK (relationship IN ('parent','guardian','caregiver')),
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending','verified','rejected','revoked')),
  verified_by uuid REFERENCES users(id),
  verified_at timestamptz,
  FOREIGN KEY (school_id, pupil_id) REFERENCES pupils(school_id, id) ON DELETE CASCADE,
  UNIQUE (school_id, parent_user_id, pupil_id)
);

CREATE TABLE IF NOT EXISTS school_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  activity_type text NOT NULL CHECK (activity_type IN ('activity','event','sports_club','academic','calendar')),
  audience text[] NOT NULL DEFAULT ARRAY['staff'],
  starts_at timestamptz,
  ends_at timestamptz,
  location text,
  created_by uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','cancelled','completed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS duty_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  activity_id uuid REFERENCES school_activities(id) ON DELETE SET NULL,
  assignee_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  pupil_id uuid,
  duty_title text NOT NULL,
  duty_role text NOT NULL CHECK (duty_role IN ('Teacher','Prefect','Other')),
  due_at timestamptz,
  instructions text,
  assigned_by uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','in_progress','submitted','reviewed','needs_follow_up','completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((assignee_user_id IS NOT NULL)::int + (pupil_id IS NOT NULL)::int = 1),
  FOREIGN KEY (school_id, pupil_id) REFERENCES pupils(school_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS activity_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  duty_assignment_id uuid NOT NULL REFERENCES duty_assignments(id) ON DELETE CASCADE,
  submitted_by uuid NOT NULL REFERENCES users(id),
  report_text text NOT NULL,
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','reviewed','needs_follow_up')),
  reviewed_by uuid REFERENCES users(id),
  review_note text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);

CREATE TABLE IF NOT EXISTS supervision_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  activity_id uuid REFERENCES school_activities(id) ON DELETE SET NULL,
  supervisor_user_id uuid NOT NULL REFERENCES users(id),
  observation text NOT NULL,
  follow_up_action text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS school_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  audience text[] NOT NULL DEFAULT ARRAY['staff'],
  class_id uuid REFERENCES classes(id) ON DELETE SET NULL,
  published_by uuid NOT NULL REFERENCES users(id),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS parent_engagement_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  parent_user_id uuid NOT NULL REFERENCES users(id),
  pupil_id uuid NOT NULL,
  request_type text NOT NULL CHECK (request_type IN ('meeting','message','support','other')),
  message text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (school_id, pupil_id) REFERENCES pupils(school_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  related_type text,
  related_id uuid,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_recipient_idx ON notifications(recipient_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable row-level security. The API must set these transaction-local values
-- after verifying the signed session and active school membership.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['classes','pupils','parent_child_links','school_activities','duty_assignments','activity_reports','supervision_records','school_notices','parent_engagement_requests','notifications','audit_logs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS school_tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY school_tenant_isolation ON %I USING (school_id = nullif(current_setting(''app.school_id'', true), '''')::uuid) WITH CHECK (school_id = nullif(current_setting(''app.school_id'', true), '''')::uuid)', t);
  END LOOP;
END $$;

-- Parent-specific reads must additionally filter through verified parent_child_links.
-- Role and parent-child authorisation are enforced in API handlers, not by client-side UI.
