-- 0005_presence_chat.sql
-- Multiplayer foundation: where every citizen stands in the world, and what they say.

ALTER TABLE cities ADD COLUMN IF NOT EXISTS layout_seed integer;
ALTER TABLE cities ADD COLUMN IF NOT EXISTS world_built_at timestamptz;

CREATE TABLE IF NOT EXISTS player_presence (
  user_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  city_code   text NOT NULL REFERENCES cities(code),
  x           numeric(10, 2) NOT NULL DEFAULT 0,
  z           numeric(10, 2) NOT NULL DEFAULT 0,
  rotation    numeric(6, 3) NOT NULL DEFAULT 0,
  online      boolean NOT NULL DEFAULT false,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS player_presence_city_idx ON player_presence (city_code, online);

CREATE TABLE IF NOT EXISTS chat_messages (
  id         bigserial PRIMARY KEY,
  user_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  city_code  text NOT NULL REFERENCES cities(code),
  channel    text NOT NULL CHECK (channel IN ('local', 'global')),
  body       text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 300),
  x          numeric(10, 2),
  z          numeric(10, 2),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_messages_city_idx ON chat_messages (city_code, created_at DESC);

-- World geometry lives on the property rows themselves: one building = one property.
ALTER TABLE properties ADD COLUMN IF NOT EXISTS position_x numeric(10, 2);
ALTER TABLE properties ADD COLUMN IF NOT EXISTS position_z numeric(10, 2);
ALTER TABLE properties ADD COLUMN IF NOT EXISTS rotation_y numeric(6, 3) NOT NULL DEFAULT 0;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS footprint_w numeric(8, 2) NOT NULL DEFAULT 8;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS footprint_d numeric(8, 2) NOT NULL DEFAULT 8;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS height_m numeric(8, 2) NOT NULL DEFAULT 6;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS ring smallint NOT NULL DEFAULT 2;
ALTER TABLE properties ADD COLUMN IF NOT EXISTS model_key text NOT NULL DEFAULT 'house';
ALTER TABLE properties ADD COLUMN IF NOT EXISTS enterable boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS properties_world_idx ON properties (city_code, ring);
