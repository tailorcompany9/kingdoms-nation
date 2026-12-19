import { pool, withTx } from '../db/pool.js';

/**
 * Deterministic city generator.
 *
 * The ring layout the owner asked for: palace at the centre, then the nobles,
 * the middle class, the poor, and farms on the outskirts. Everything is written
 * into the database as real land parcels and properties, so the world you walk
 * through is the same data the economy, ownership and jobs systems read.
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RINGS = [
  { ring: 0, radius: 0, zone: 'mixed', kind: 'palace' },
  { ring: 1, radius: 62, zone: 'residential', kind: 'villa' },
  { ring: 2, radius: 104, zone: 'mixed', kind: 'house' },
  { ring: 3, radius: 146, zone: 'residential', kind: 'house' },
  { ring: 4, radius: 196, zone: 'agricultural', kind: 'farm' },
];

const MARKET_ANGLES = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

export function buildPlan(seed) {
  const rnd = mulberry32(seed);
  const buildings = [];

  // The palace: a large keep with four towers at the exact centre.
  buildings.push({
    code: 'palace',
    kind: 'palace',
    model: 'palace',
    x: 0,
    z: 0,
    w: 34,
    d: 30,
    h: 26,
    rotation: 0,
    ring: 0,
    enterable: true,
  });

  for (const band of RINGS.slice(1)) {
    const count = band.ring === 1 ? 14 : band.ring === 2 ? 26 : band.ring === 3 ? 30 : 14;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + (rnd() - 0.5) * 0.08;
      // Keep the four main avenues clear.
      const onAvenue = MARKET_ANGLES.some((a) => Math.abs(((angle - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) > Math.PI - 0.14);
      if (onAvenue && band.ring !== 4) continue;

      const radius = band.radius + (rnd() - 0.5) * (band.ring === 4 ? 26 : 14);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const size =
        band.ring === 1 ? 12 + rnd() * 6 : band.ring === 2 ? 9 + rnd() * 5 : band.ring === 3 ? 7 + rnd() * 4 : 16 + rnd() * 10;
      const height =
        band.ring === 1 ? 12 + rnd() * 8 : band.ring === 2 ? 8 + rnd() * 6 : band.ring === 3 ? 5 + rnd() * 3 : 5 + rnd() * 3;

      buildings.push({
        code: `${band.ring === 4 ? 'farm' : 'b'}-${band.ring}-${i}`,
        kind: band.kind,
        model: band.ring === 4 ? 'farm' : band.ring === 1 ? 'manor' : 'house',
        x,
        z,
        w: size,
        d: size * (0.7 + rnd() * 0.5),
        h: height,
        rotation: -angle,
        ring: band.ring,
        enterable: band.ring !== 3,
      });
    }
  }

  // Market stalls on the four avenues, just outside the noble ring.
  MARKET_ANGLES.forEach((angle, index) => {
    for (let j = 0; j < 3; j += 1) {
      const radius = 76 + j * 12;
      buildings.push({
        code: `stall-${index}-${j}`,
        kind: 'shop',
        model: 'stall',
        x: Math.cos(angle) * radius + Math.cos(angle + Math.PI / 2) * 6,
        z: Math.sin(angle) * radius + Math.sin(angle + Math.PI / 2) * 6,
        w: 7,
        d: 5,
        h: 4,
        rotation: -angle,
        ring: 2,
        enterable: true,
      });
    }
  });

  return {
    buildings,
    wallRadius: 176,
    roads: {
      ringRadii: [42, 84, 126, 168],
      avenues: MARKET_ANGLES.concat([Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]),
      avenueWidth: 8,
      ringWidth: 7,
    },
    spawn: { x: 0, z: 58, rotation: Math.PI },
  };
}

/** Build the world for a city once; safe to call on every boot. */
export async function ensureWorld(cityCode = 'capital') {
  const { rows } = await pool.query('SELECT code, layout_seed, world_built_at FROM cities WHERE code = $1', [cityCode]);
  const city = rows[0];
  if (!city) return null;
  if (city.world_built_at) return { cityCode, built: false };

  const seed = city.layout_seed || 20261219;
  const plan = buildPlan(seed);

  await withTx(async (client) => {
    for (const b of plan.buildings) {
      const parcelCode = `${cityCode.toUpperCase()}-${b.code}`;
      const { rows: parcelRows } = await client.query(
        `INSERT INTO land_parcels (code, city_code, zone_kind, area_m2, base_price, status, map_x, map_y)
         VALUES ($1, $2, $3, $4, $5, 'unowned', $6, $7)
         ON CONFLICT (code) DO NOTHING
         RETURNING id`,
        [
          parcelCode,
          cityCode,
          b.ring === 4 ? 'agricultural' : b.kind === 'shop' ? 'commercial' : 'residential',
          Math.round(b.w * b.d),
          Math.round(b.w * b.d * 12),
          b.x,
          b.z,
        ],
      );
      const parcelId = parcelRows[0]?.id || null;

      await client.query(
        `INSERT INTO properties
           (code, parcel_id, city_code, kind, area_m2, floors, status, value, position_x, position_z,
            rotation_y, footprint_w, footprint_d, height_m, ring, model_key, enterable)
         VALUES ($1, $2, $3, $4, $5, $6, 'owned', $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         ON CONFLICT (code) DO NOTHING`,
        [
          `${cityCode.toUpperCase()}-${b.code}`,
          parcelId,
          cityCode,
          b.kind === 'palace' ? 'tower' : b.kind === 'farm' ? 'farm' : b.kind === 'shop' ? 'shop' : b.model === 'manor' ? 'villa' : 'house',
          Math.round(b.w * b.d),
          Math.max(1, Math.round(b.h / 4)),
          Math.round(b.w * b.d * 40),
          b.x,
          b.z,
          b.rotation,
          b.w,
          b.d,
          b.h,
          b.ring,
          b.model,
          b.enterable,
        ],
      );
    }

    await client.query('UPDATE cities SET layout_seed = $2, world_built_at = now() WHERE code = $1', [cityCode, seed]);
  });

  return { cityCode, built: true, buildings: plan.buildings.length };
}

export async function worldSnapshot(cityCode = 'capital') {
  const [cityRows, propRows, presenceRows] = await Promise.all([
    pool.query('SELECT code, name_ar, name_en, population, area_km2, layout_seed FROM cities WHERE code = $1', [cityCode]),
    pool.query(
      `SELECT code, kind, model_key, position_x, position_z, rotation_y, footprint_w, footprint_d, height_m,
              ring, enterable, owner_user_id, owner_company_id, status
         FROM properties
        WHERE city_code = $1 AND deleted_at IS NULL AND position_x IS NOT NULL
        ORDER BY ring, code`,
      [cityCode],
    ),
    pool.query(
      `SELECT p.user_id, p.x, p.z, p.rotation, u.username, pr.display_name
         FROM player_presence p
         JOIN users u ON u.id = p.user_id
         LEFT JOIN profiles pr ON pr.user_id = p.user_id
        WHERE p.city_code = $1 AND p.online = true AND p.updated_at > now() - interval '2 minutes'`,
      [cityCode],
    ),
  ]);

  const city = cityRows.rows[0];
  if (!city) return null;
  const plan = buildPlan(city.layout_seed || 20261219);

  return {
    city: {
      code: city.code,
      nameAr: city.name_ar,
      nameEn: city.name_en,
      population: city.population,
      areaKm2: Number(city.area_km2),
    },
    layout: {
      wallRadius: plan.wallRadius,
      roads: plan.roads,
      spawn: plan.spawn,
    },
    buildings: propRows.rows.map((b) => ({
      id: b.code,
      kind: b.kind,
      model: b.model_key,
      x: Number(b.position_x),
      z: Number(b.position_z),
      rotation: Number(b.rotation_y),
      w: Number(b.footprint_w),
      d: Number(b.footprint_d),
      h: Number(b.height_m),
      ring: b.ring,
      enterable: b.enterable,
      owned: Boolean(b.owner_user_id || b.owner_company_id),
      status: b.status,
    })),
    players: presenceRows.rows.map((p) => ({
      userId: p.user_id,
      username: p.username,
      name: p.display_name || p.username,
      x: Number(p.x),
      z: Number(p.z),
      rotation: Number(p.rotation),
    })),
  };
}
