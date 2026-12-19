-- 0001_reference.sql
-- Reference data the state cannot run without: roles, permissions, the nation
-- row, the capital and the first cities, the 14 ministries and the sim clock.
-- Every statement is idempotent so it is safe on every boot.

INSERT INTO roles (code, name_ar, name_en, rank, scope_note) VALUES
  ('king',               'الملك',              'King',                100, 'صاحب السلطة العليا في الدولة'),
  ('minister',           'وزير',               'Minister',             80, 'رئيس وزارة داخل مجلس الوزراء'),
  ('government_official','مسؤول حكومي',        'Government Official',  60, 'موظف قيادي في وزارة'),
  ('military_officer',   'ضابط عسكري',         'Military Officer',     55, 'قيادة عسكرية داخل الجيش'),
  ('security_officer',   'ضابط أمن',           'Security Officer',     50, 'شرطة وأمن وإنفاذ قانون'),
  ('company_owner',      'صاحب شركة',          'Company Owner',        40, 'مالك شركة مسجلة'),
  ('citizen',            'مواطن',              'Citizen',              10, 'مواطن في الدولة')
ON CONFLICT (code) DO UPDATE
  SET name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en, rank = EXCLUDED.rank;

INSERT INTO permissions (code, name_ar, name_en) VALUES
  ('royal.view',          'عرض لوحة الملك',       'View royal dashboard'),
  ('royal.manage',        'إدارة الدولة',          'Manage the state'),
  ('gov.ministry.view',   'عرض بيانات الوزارة',   'View ministry data'),
  ('gov.budget.approve',  'اعتماد الميزانية',     'Approve budget'),
  ('military.command',    'القيادة العسكرية',     'Military command'),
  ('security.audit.view', 'مراجعة سجلات الأمن',   'Review security audit'),
  ('company.create',      'تأسيس شركة',           'Create company'),
  ('property.own',        'تملك عقار',            'Own property'),
  ('job.apply',           'التقدم لوظيفة',        'Apply for a job'),
  ('market.trade',        'التجارة في السوق',     'Trade in the market')
ON CONFLICT (code) DO UPDATE SET name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en;

INSERT INTO role_permissions (role_code, permission_code)
SELECT 'king', code FROM permissions
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_code, permission_code) VALUES
  ('minister',            'gov.ministry.view'),
  ('minister',            'gov.budget.approve'),
  ('government_official', 'gov.ministry.view'),
  ('military_officer',    'military.command'),
  ('security_officer',    'security.audit.view'),
  ('company_owner',       'company.create'),
  ('company_owner',       'property.own'),
  ('company_owner',       'market.trade'),
  ('citizen',             'job.apply'),
  ('citizen',             'property.own'),
  ('citizen',             'market.trade')
ON CONFLICT DO NOTHING;

INSERT INTO cities (code, name_ar, name_en, kind, is_capital, population, area_km2, budget, map_x, map_y) VALUES
  ('capital',  'المدينة الملكية', 'The Royal City', 'capital', true,  120000, 180.00, 0, 50.0, 50.0),
  ('northport','ميناء الشمال','Northport',  'city',    false,  48000,  95.00, 0, 48.0, 18.0),
  ('sahil',    'الساحل',    'Al Sahil',     'city',    false,  36000, 120.00, 0, 22.0, 32.0),
  ('waha',     'الواحة',    'Al Waha',      'city',    false,  21000, 210.00, 0, 26.0, 74.0),
  ('jabal',    'الجبال',    'Al Jabal',     'city',    false,  17000, 260.00, 0, 74.0, 78.0),
  ('sharq',    'الشرق',     'Al Sharq',     'city',    false,  29000, 150.00, 0, 78.0, 40.0)
ON CONFLICT (code) DO NOTHING;

INSERT INTO ministries (code, name_ar, name_en) VALUES
  ('finance',    'وزارة المالية',      'Ministry of Finance'),
  ('interior',   'وزارة الداخلية',     'Ministry of Interior'),
  ('defense',    'وزارة الدفاع',       'Ministry of Defense'),
  ('trade',      'وزارة التجارة',      'Ministry of Trade'),
  ('economy',    'وزارة الاقتصاد',     'Ministry of Economy'),
  ('housing',    'وزارة الإسكان',      'Ministry of Housing'),
  ('health',     'وزارة الصحة',        'Ministry of Health'),
  ('education',  'وزارة التعليم',      'Ministry of Education'),
  ('transport',  'وزارة النقل',        'Ministry of Transport'),
  ('energy',     'وزارة الطاقة',       'Ministry of Energy'),
  ('foreign',    'وزارة الخارجية',     'Ministry of Foreign Affairs'),
  ('industry',   'وزارة الصناعة',      'Ministry of Industry'),
  ('agriculture','وزارة الزراعة',      'Ministry of Agriculture'),
  ('telecom',    'وزارة الاتصالات',    'Ministry of Communications')
ON CONFLICT (code) DO UPDATE SET name_ar = EXCLUDED.name_ar, name_en = EXCLUDED.name_en;

-- The state treasury: one account, owned by the state itself.
INSERT INTO bank_accounts (owner_type, owner_id, account_no, currency_code, balance)
VALUES ('state', NULL, 'KD0000000001', 'KGD', 0)
ON CONFLICT (account_no) DO NOTHING;

INSERT INTO nation_state (id, name_ar, name_en, motto_ar, motto_en, capital_city_code, treasury_account_id, founded_at)
SELECT 1, 'مملكة كينجدومز', 'Kingdom of KINGDOMS',
       'من الأرض تُبنى الدولة، وبالنظام تدوم',
       'Built from land, sustained by order',
       'capital',
       (SELECT id FROM bank_accounts WHERE account_no = 'KD0000000001'),
       now()
WHERE NOT EXISTS (SELECT 1 FROM nation_state WHERE id = 1);

UPDATE nation_state
   SET treasury_account_id = coalesce(treasury_account_id, (SELECT id FROM bank_accounts WHERE account_no = 'KD0000000001'))
 WHERE id = 1;

INSERT INTO sim_clock (id, tick_seconds, current_day, status)
VALUES (1, 60, 1, 'idle')
ON CONFLICT (id) DO NOTHING;
