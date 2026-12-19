-- 0002_core_world.sql
-- The skeleton of the world: districts, land, properties, companies, jobs,
-- ministries, laws, news and the simulation clock.
-- Phase 1 creates the structure; each later phase fills in the behaviour.

-- ---------------------------------------------------------------- world
CREATE TABLE IF NOT EXISTS districts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_code   text NOT NULL REFERENCES cities(code) ON DELETE CASCADE,
  code        text NOT NULL,
  name_ar     text NOT NULL,
  name_en     text NOT NULL,
  zone_kind   text NOT NULL CHECK (zone_kind IN ('residential', 'commercial', 'industrial', 'agricultural', 'tourist', 'port', 'airport', 'mixed')),
  area_km2    numeric(10, 2) NOT NULL DEFAULT 0,
  population  integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (city_code, code)
);

CREATE TABLE IF NOT EXISTS land_parcels (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text NOT NULL UNIQUE,
  city_code        text NOT NULL REFERENCES cities(code),
  district_id      uuid REFERENCES districts(id),
  zone_kind        text NOT NULL CHECK (zone_kind IN ('residential', 'commercial', 'industrial', 'agricultural', 'tourist', 'port', 'airport', 'mixed')),
  area_m2          numeric(12, 2) NOT NULL CHECK (area_m2 > 0),
  base_price       numeric(18, 2) NOT NULL CHECK (base_price >= 0),
  status           text NOT NULL DEFAULT 'unowned' CHECK (status IN ('unowned', 'owned', 'reserved', 'under_construction')),
  owner_user_id    uuid REFERENCES users(id),
  owner_company_id uuid,
  map_x            numeric(6, 3),
  map_y            numeric(6, 3),
  created_at       timestamptz NOT NULL DEFAULT now(),
  -- A parcel can never belong to a player and a company at the same time.
  CONSTRAINT land_single_owner CHECK (owner_user_id IS NULL OR owner_company_id IS NULL)
);
CREATE INDEX IF NOT EXISTS land_parcels_city_idx ON land_parcels (city_code, status);
CREATE INDEX IF NOT EXISTS land_parcels_owner_idx ON land_parcels (owner_user_id);

CREATE TABLE IF NOT EXISTS properties (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text NOT NULL UNIQUE,
  parcel_id        uuid REFERENCES land_parcels(id),
  city_code        text NOT NULL REFERENCES cities(code),
  district_id      uuid REFERENCES districts(id),
  kind             text NOT NULL CHECK (kind IN ('house', 'apartment', 'villa', 'tower', 'office', 'shop', 'warehouse', 'factory', 'farm', 'hotel')),
  area_m2          numeric(12, 2) NOT NULL DEFAULT 0,
  rooms            smallint NOT NULL DEFAULT 0,
  floors           smallint NOT NULL DEFAULT 1,
  owner_user_id    uuid REFERENCES users(id),
  owner_company_id uuid,
  status           text NOT NULL DEFAULT 'owned' CHECK (status IN ('owned', 'rented', 'under_construction', 'for_sale', 'demolished')),
  value            numeric(18, 2) NOT NULL DEFAULT 0,
  purchase_price   numeric(18, 2),
  purchased_at     timestamptz,
  deleted_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT property_single_owner CHECK (owner_user_id IS NULL OR owner_company_id IS NULL)
);
CREATE INDEX IF NOT EXISTS properties_owner_idx ON properties (owner_user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS properties_city_idx ON properties (city_code, kind);

CREATE TABLE IF NOT EXISTS property_ownership_history (
  id                  bigserial PRIMARY KEY,
  property_id         uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  from_owner_user_id  uuid REFERENCES users(id),
  to_owner_user_id    uuid REFERENCES users(id),
  price               numeric(18, 2) NOT NULL DEFAULT 0,
  reason              text NOT NULL DEFAULT 'sale',
  transferred_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS leases (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id      uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  landlord_user_id uuid NOT NULL REFERENCES users(id),
  tenant_user_id   uuid NOT NULL REFERENCES users(id),
  rent_amount      numeric(18, 2) NOT NULL CHECK (rent_amount > 0),
  currency_code    text NOT NULL DEFAULT 'KGD',
  deposit          numeric(18, 2) NOT NULL DEFAULT 0,
  starts_at        timestamptz NOT NULL DEFAULT now(),
  ends_at          timestamptz,
  status           text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'cancelled')),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leases_property_idx ON leases (property_id, status);

-- ---------------------------------------------------------------- companies
CREATE TABLE IF NOT EXISTS companies (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL,
  slug            text NOT NULL UNIQUE,
  sector          text NOT NULL,
  owner_user_id   uuid NOT NULL REFERENCES users(id),
  city_code       text REFERENCES cities(code),
  license_no      text NOT NULL UNIQUE,
  capital         numeric(18, 2) NOT NULL DEFAULT 0 CHECK (capital >= 0),
  shares_total    integer NOT NULL DEFAULT 1000 CHECK (shares_total > 0),
  share_price     numeric(18, 4) NOT NULL DEFAULT 1,
  bank_account_id uuid REFERENCES bank_accounts(id),
  status          text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS companies_owner_idx ON companies (owner_user_id);

CREATE TABLE IF NOT EXISTS company_shares (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     uuid NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  holder_user_id uuid NOT NULL REFERENCES users(id),
  shares         integer NOT NULL CHECK (shares > 0),
  avg_price      numeric(18, 4) NOT NULL DEFAULT 1,
  acquired_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, holder_user_id)
);

-- ---------------------------------------------------------------- work
CREATE TABLE IF NOT EXISTS job_postings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  uuid REFERENCES companies(id) ON DELETE CASCADE,
  ministry_code text,
  kind        text NOT NULL DEFAULT 'private' CHECK (kind IN ('private', 'government', 'military', 'security')),
  title_ar    text NOT NULL,
  title_en    text NOT NULL,
  city_code   text REFERENCES cities(code),
  salary      numeric(18, 2) NOT NULL CHECK (salary >= 0),
  slots       smallint NOT NULL DEFAULT 1,
  min_experience smallint NOT NULL DEFAULT 0,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS employments (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL REFERENCES users(id),
  job_posting_id    uuid REFERENCES job_postings(id),
  employer_company_id uuid REFERENCES companies(id),
  ministry_code     text,
  role_title        text NOT NULL,
  salary            numeric(18, 2) NOT NULL DEFAULT 0,
  status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'suspended')),
  started_at        timestamptz NOT NULL DEFAULT now(),
  ended_at          timestamptz
);
CREATE INDEX IF NOT EXISTS employments_user_idx ON employments (user_id, status);

-- ---------------------------------------------------------------- government
CREATE TABLE IF NOT EXISTS ministries (
  code           text PRIMARY KEY,
  name_ar        text NOT NULL,
  name_en        text NOT NULL,
  budget         numeric(18, 2) NOT NULL DEFAULT 0,
  spent          numeric(18, 2) NOT NULL DEFAULT 0,
  minister_user_id uuid REFERENCES users(id),
  status         text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS laws (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code          text NOT NULL UNIQUE,
  title_ar      text NOT NULL,
  title_en      text NOT NULL,
  category      text NOT NULL,
  body_ar       text,
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected', 'repealed')),
  approved_by   uuid REFERENCES users(id),
  approved_at   timestamptz,
  effective_from timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- news & notifications
CREATE TABLE IF NOT EXISTS news_articles (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title_ar     text NOT NULL,
  title_en     text NOT NULL,
  body_ar      text,
  body_en      text,
  category     text NOT NULL DEFAULT 'general',
  published_by uuid REFERENCES users(id),
  published_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS news_published_idx ON news_articles (published_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id         bigserial PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       text NOT NULL,
  title_ar   text NOT NULL,
  title_en   text NOT NULL,
  body_ar    text,
  body_en    text,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, created_at DESC);

-- ---------------------------------------------------------------- simulation
CREATE TABLE IF NOT EXISTS sim_clock (
  id          smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  tick_seconds integer NOT NULL DEFAULT 60,
  current_day  integer NOT NULL DEFAULT 1,
  last_tick_at timestamptz,
  status       text NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'running', 'paused'))
);

CREATE TABLE IF NOT EXISTS sim_events (
  id           bigserial PRIMARY KEY,
  kind         text NOT NULL,
  payload      jsonb,
  scheduled_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sim_events_pending_idx ON sim_events (processed_at, scheduled_at);
