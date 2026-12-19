-- 0001_identity.sql
-- Identity, sessions, roles, audit, the national ledger foundation and the state itself.
-- Every table is owned by the server. The client never holds money or ownership.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------- roles & permissions
CREATE TABLE IF NOT EXISTS roles (
  code        text PRIMARY KEY,
  name_ar     text NOT NULL,
  name_en     text NOT NULL,
  rank        smallint NOT NULL,
  scope_note  text
);

CREATE TABLE IF NOT EXISTS permissions (
  code     text PRIMARY KEY,
  name_ar  text NOT NULL,
  name_en  text NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_code       text NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  permission_code text NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);

-- ---------------------------------------------------------------- cities (needed by profiles)
CREATE TABLE IF NOT EXISTS cities (
  code        text PRIMARY KEY,
  name_ar     text NOT NULL,
  name_en     text NOT NULL,
  kind        text NOT NULL DEFAULT 'city' CHECK (kind IN ('capital', 'city', 'town')),
  is_capital  boolean NOT NULL DEFAULT false,
  population  integer NOT NULL DEFAULT 0 CHECK (population >= 0),
  area_km2    numeric(10, 2) NOT NULL DEFAULT 0 CHECK (area_km2 >= 0),
  budget      numeric(18, 2) NOT NULL DEFAULT 0 CHECK (budget >= 0),
  map_x       numeric(6, 3),
  map_y       numeric(6, 3),
  founded_at  timestamptz NOT NULL DEFAULT now(),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- accounts
CREATE TABLE IF NOT EXISTS users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username        text NOT NULL,
  email           text NOT NULL,
  password_hash   text NOT NULL,
  locale          text NOT NULL DEFAULT 'ar' CHECK (locale IN ('ar', 'en')),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),
  failed_attempts smallint NOT NULL DEFAULT 0,
  locked_until    timestamptz,
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_key ON users (lower(username));
CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (lower(email));

CREATE TABLE IF NOT EXISTS profiles (
  user_id      uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 48),
  bio          text CHECK (bio IS NULL OR char_length(bio) <= 280),
  city_code    text REFERENCES cities(code),
  reputation   integer NOT NULL DEFAULT 0,
  joined_at    timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS citizens (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  city_code  text REFERENCES cities(code),
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  joined_at  timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_code  text NOT NULL REFERENCES roles(code),
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES users(id),
  PRIMARY KEY (user_id, role_code)
);

CREATE TABLE IF NOT EXISTS sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   text NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  ip           inet,
  user_agent   text
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  id         bigserial PRIMARY KEY,
  identifier text NOT NULL,
  ip         inet,
  success    boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_identifier_idx ON login_attempts (lower(identifier), created_at DESC);

-- ---------------------------------------------------------------- audit trail
CREATE TABLE IF NOT EXISTS audit_log (
  id            bigserial PRIMARY KEY,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action        text NOT NULL,
  entity_type   text,
  entity_id     text,
  metadata      jsonb,
  ip            inet,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_log_actor_idx ON audit_log (actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_log_action_idx ON audit_log (action, created_at DESC);

-- ---------------------------------------------------------------- money (server-side only)
CREATE TABLE IF NOT EXISTS bank_accounts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_type    text NOT NULL CHECK (owner_type IN ('player', 'company', 'state', 'bank', 'npc')),
  owner_id      uuid,
  account_no    text NOT NULL UNIQUE,
  currency_code text NOT NULL DEFAULT 'KGD',
  balance       numeric(18, 2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'frozen', 'closed')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS bank_accounts_owner_key
  ON bank_accounts (owner_type, owner_id) WHERE owner_id IS NOT NULL;

-- One row per movement of money. debit -> credit, always inside one transaction.
CREATE TABLE IF NOT EXISTS transactions (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference         text NOT NULL UNIQUE,
  kind              text NOT NULL,
  status            text NOT NULL DEFAULT 'posted' CHECK (status IN ('pending', 'posted', 'failed', 'reversed')),
  amount            numeric(18, 2) NOT NULL CHECK (amount > 0),
  currency_code     text NOT NULL DEFAULT 'KGD',
  debit_account_id  uuid REFERENCES bank_accounts(id),
  credit_account_id uuid REFERENCES bank_accounts(id),
  metadata          jsonb,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transactions_distinct_accounts CHECK (debit_account_id IS DISTINCT FROM credit_account_id)
);
CREATE INDEX IF NOT EXISTS transactions_created_idx ON transactions (created_at DESC);

-- ---------------------------------------------------------------- the state
CREATE TABLE IF NOT EXISTS nation_state (
  id                   smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name_ar              text NOT NULL,
  name_en              text NOT NULL,
  motto_ar             text,
  motto_en             text,
  founded_at           timestamptz NOT NULL DEFAULT now(),
  capital_city_code    text REFERENCES cities(code),
  currency_code        text NOT NULL DEFAULT 'KGD',
  currency_ar          text NOT NULL DEFAULT 'دينار',
  currency_en          text NOT NULL DEFAULT 'Dinar',
  monarch_user_id      uuid REFERENCES users(id),
  treasury_account_id  uuid REFERENCES bank_accounts(id),
  tax_rate_corporate   numeric(5, 2) NOT NULL DEFAULT 15.00,
  tax_rate_income      numeric(5, 2) NOT NULL DEFAULT 5.00,
  updated_at           timestamptz NOT NULL DEFAULT now()
);
