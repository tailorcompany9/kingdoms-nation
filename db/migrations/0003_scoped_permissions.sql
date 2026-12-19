-- 0003_scoped_permissions.sql
-- Phase 2: ministry-scoped authority and military/security rank tiers.
-- A role assignment can now carry a scope: which ministry it governs, and the
-- rank tier inside a force. A minister of finance is not a minister of health.

ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS scope_ministry text REFERENCES ministries(code);
ALTER TABLE user_roles ADD COLUMN IF NOT EXISTS scope_rank smallint;

INSERT INTO permissions (code, name_ar, name_en) VALUES
  ('ministry.view',            'عرض بيانات الوزارة',     'View ministry data'),
  ('ministry.manage',          'إدارة الوزارة',          'Manage ministry'),
  ('ministry.budget.approve',  'اعتماد ميزانية الوزارة', 'Approve ministry budget'),
  ('military.command.unit',    'قيادة وحدة',             'Command a unit'),
  ('military.command.region',  'قيادة منطقة عسكرية',     'Command a military region'),
  ('military.command.army',    'قيادة الجيش',            'Command the army'),
  ('security.patrol',          'تسيير دوريات',           'Run patrols'),
  ('security.detain',          'توقيف وتحقيق',           'Detain and investigate')
ON CONFLICT (code) DO UPDATE SET name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en;

-- The King holds every permission, including the ones added after his role was seeded.
INSERT INTO role_permissions (role_code, permission_code)
SELECT 'king', code FROM permissions
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_code, permission_code) VALUES
  ('minister',            'ministry.view'),
  ('minister',            'ministry.manage'),
  ('minister',            'ministry.budget.approve'),
  ('government_official', 'ministry.view'),
  ('military_officer',    'military.command.unit'),
  ('security_officer',    'security.patrol'),
  ('security_officer',    'security.detain'),
  ('security_officer',    'security.audit.view')
ON CONFLICT DO NOTHING;

-- Every ministry gets an official staff register row per ministry code already in ministries.
CREATE TABLE IF NOT EXISTS ministry_reports (
  id            bigserial PRIMARY KEY,
  ministry_code text NOT NULL REFERENCES ministries(code) ON DELETE CASCADE,
  author_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  title_ar      text NOT NULL,
  title_en      text NOT NULL,
  body          text,
  period_start  date,
  period_end    date,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ministry_reports_idx ON ministry_reports (ministry_code, created_at DESC);
