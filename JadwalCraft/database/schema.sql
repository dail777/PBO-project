-- ARAHIN database schema (PostgreSQL)
-- Jalankan file ini pada database kosong bernama arahin_db.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username VARCHAR(40) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_lower ON users (LOWER(username));
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON users (LOWER(email));

CREATE TABLE IF NOT EXISTS user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_id UUID NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions(user_id);

CREATE TABLE IF NOT EXISTS activity_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    color VARCHAR(7) NOT NULL DEFAULT '#2563EB' CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
    priority SMALLINT NOT NULL DEFAULT 2,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_activity_types_user_name UNIQUE (user_id, name),
    CONSTRAINT uq_activity_types_id_user UNIQUE (id, user_id),
    CONSTRAINT chk_activity_types_priority CHECK (priority BETWEEN 1 AND 20),
    CONSTRAINT uq_activity_types_user_priority
      UNIQUE (user_id, priority) DEFERRABLE INITIALLY IMMEDIATE
);
ALTER TABLE activity_types DROP CONSTRAINT IF EXISTS activity_types_priority_check;
ALTER TABLE activity_types DROP CONSTRAINT IF EXISTS chk_activity_types_priority;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM activity_types GROUP BY user_id HAVING COUNT(*) > 20
  ) THEN
    RAISE EXCEPTION 'A user cannot have more than 20 activity categories.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM activity_types GROUP BY user_id, priority HAVING COUNT(*) > 1
  ) THEN
    ALTER TABLE activity_types DROP CONSTRAINT IF EXISTS uq_activity_types_user_priority;
    DROP INDEX IF EXISTS uq_activity_types_user_priority;
    WITH ranked_types AS (
      SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY priority, created_at, name, id) AS new_priority
      FROM activity_types
    )
    UPDATE activity_types AS target
    SET priority = ranked_types.new_priority
    FROM ranked_types
    WHERE target.id = ranked_types.id;
  END IF;
END
$$;
ALTER TABLE activity_types
  ADD CONSTRAINT chk_activity_types_priority CHECK (priority BETWEEN 1 AND 20);
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_activity_types_user_priority' AND conrelid = 'activity_types'::regclass
  ) THEN
    DROP INDEX IF EXISTS uq_activity_types_user_priority;
    ALTER TABLE activity_types
      ADD CONSTRAINT uq_activity_types_user_priority
      UNIQUE (user_id, priority) DEFERRABLE INITIALLY IMMEDIATE;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity_type_id UUID NOT NULL,
    title VARCHAR(150) NOT NULL,
    description TEXT,
    color VARCHAR(7) NOT NULL DEFAULT '#4A8298',
    schedule_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    is_routine BOOLEAN NOT NULL DEFAULT FALSE,
    repeat_type VARCHAR(10) NOT NULL DEFAULT 'none' CHECK (repeat_type IN ('none', 'daily', 'weekly', 'monthly')),
    repeat_days SMALLINT[] NOT NULL DEFAULT '{}',
    repeat_until DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_schedule_activity_type_owner
      FOREIGN KEY (activity_type_id, user_id)
      REFERENCES activity_types(id, user_id) ON DELETE RESTRICT,
    CONSTRAINT chk_schedule_time CHECK (end_time > start_time),
    CONSTRAINT chk_schedules_color CHECK (color ~ '^#[0-9A-Fa-f]{6}$'),
    CONSTRAINT chk_schedule_repeat CHECK (
      (repeat_type = 'none' AND is_routine = FALSE AND repeat_until IS NULL)
      OR
      (repeat_type <> 'none' AND is_routine = TRUE AND repeat_until IS NOT NULL AND repeat_until >= schedule_date)
    ),
    CONSTRAINT chk_repeat_days CHECK (
      repeat_type <> 'weekly' OR (
        cardinality(repeat_days) = 0 OR
        (repeat_days <@ ARRAY[1,2,3,4,5,6,7]::SMALLINT[])
      )
    )
);
ALTER TABLE schedules ADD COLUMN IF NOT EXISTS color VARCHAR(7);
UPDATE schedules s
SET color = at.color
FROM activity_types at
WHERE s.activity_type_id = at.id AND s.color IS NULL;
UPDATE schedules SET color = '#4A8298' WHERE color IS NULL;
ALTER TABLE schedules ALTER COLUMN color SET DEFAULT '#4A8298';
ALTER TABLE schedules ALTER COLUMN color SET NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_schedules_color' AND conrelid = 'schedules'::regclass
  ) THEN
    ALTER TABLE schedules
      ADD CONSTRAINT chk_schedules_color CHECK (color ~ '^#[0-9A-Fa-f]{6}$');
  END IF;
END
$$;
CREATE INDEX IF NOT EXISTS idx_schedules_user_date ON schedules(user_id, schedule_date);
CREATE INDEX IF NOT EXISTS idx_schedules_activity_type ON schedules(activity_type_id);

CREATE TABLE IF NOT EXISTS schedule_occurrence_overrides (
    schedule_id UUID NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
    occurrence_date DATE NOT NULL,
    actual_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (schedule_id, occurrence_date),
    CONSTRAINT chk_occurrence_override_time CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS idx_schedule_overrides_actual_date
  ON schedule_occurrence_overrides(actual_date);

CREATE TABLE IF NOT EXISTS notification_settings (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    reminder_minutes INTEGER NOT NULL DEFAULT 15 CHECK (reminder_minutes BETWEEN 0 AND 10080),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    schedule_id UUID REFERENCES schedules(id) ON DELETE SET NULL,
    occurrence_date DATE NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status VARCHAR(20) NOT NULL DEFAULT 'shown' CHECK (status IN ('shown', 'failed', 'dismissed')),
    message TEXT
);
CREATE INDEX IF NOT EXISTS idx_notification_logs_user ON notification_logs(user_id, sent_at DESC);

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    timezone VARCHAR(80) NOT NULL DEFAULT 'UTC',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS push_notification_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id UUID NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
    schedule_id UUID NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
    occurrence_date DATE NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (subscription_id, schedule_id, occurrence_date)
);

-- Rekap tidak dibuat sebagai tabel karena datanya dihitung dari schedules
-- agar hasil rangkuman selalu mengikuti data jadwal terkini.
