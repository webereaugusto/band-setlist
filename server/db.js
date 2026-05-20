const { createClient } = require('@libsql/client');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_FILE = path.join(DATA_DIR, 'setlist.db').replace(/\\/g, '/');
const isVercel = process.env.VERCEL === '1';

function resolveDatabaseUrl() {
  if (process.env.TURSO_DATABASE_URL) return process.env.TURSO_DATABASE_URL;
  if (isVercel) {
    throw new Error(
      'Configure TURSO_DATABASE_URL e TURSO_AUTH_TOKEN nas variáveis de ambiente da Vercel (Turso).'
    );
  }
  return `file:${DB_FILE}`;
}

let client;
let schemaReady = false;

function getClient() {
  if (!client) {
    client = createClient({
      url: resolveDatabaseUrl(),
      authToken: process.env.TURSO_AUTH_TOKEN || undefined,
    });
  }
  return client;
}

const SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS bands (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    band_id INTEGER NOT NULL REFERENCES bands(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    UNIQUE(band_id, display_name)
  )`,
  `CREATE TABLE IF NOT EXISTS picks (
    member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    song_pos INTEGER NOT NULL,
    rating TEXT,
    note TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (member_id, song_pos)
  )`,
  `CREATE TABLE IF NOT EXISTS blocked_artists (
    band_id INTEGER NOT NULL REFERENCES bands(id) ON DELETE CASCADE,
    artist TEXT NOT NULL,
    PRIMARY KEY (band_id, artist)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_members_band ON members(band_id)`,
  `CREATE INDEX IF NOT EXISTS idx_picks_member ON picks(member_id)`,
  `CREATE INDEX IF NOT EXISTS idx_blocked_band ON blocked_artists(band_id)`,
];

async function ensureSchema() {
  if (schemaReady) return;
  const c = getClient();
  for (const sql of SCHEMA_SQL) {
    await c.execute(sql);
  }
  schemaReady = true;
}

async function queryOne(sql, args = []) {
  await ensureSchema();
  const result = await getClient().execute({ sql, args });
  return result.rows[0] || null;
}

async function queryAll(sql, args = []) {
  await ensureSchema();
  const result = await getClient().execute({ sql, args });
  return result.rows;
}

async function execute(sql, args = []) {
  await ensureSchema();
  return getClient().execute({ sql, args });
}

async function batch(statements) {
  await ensureSchema();
  return getClient().batch(statements, 'write');
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

async function generateBandCode() {
  let code;
  do {
    code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
  } while (await queryOne('SELECT 1 AS x FROM bands WHERE code = ?', [code]));
  return code;
}

async function getBandById(id) {
  return queryOne('SELECT * FROM bands WHERE id = ?', [id]);
}

async function getBandByCode(code) {
  return queryOne('SELECT * FROM bands WHERE code = ?', [String(code).toUpperCase().trim()]);
}

async function getMembers(bandId) {
  return queryAll(
    'SELECT * FROM members WHERE band_id = ? ORDER BY is_admin DESC, display_name',
    [bandId]
  );
}

async function getMemberPickStats(bandId) {
  return queryAll(
    `SELECT m.id, m.display_name, m.is_admin,
      COUNT(CASE WHEN p.rating IN ('e','t') THEN 1 END) AS pick_count,
      COUNT(CASE WHEN p.rating = 'e' THEN 1 END) AS chosen_count
    FROM members m
    LEFT JOIN picks p ON p.member_id = m.id
    WHERE m.band_id = ?
    GROUP BY m.id
    ORDER BY m.is_admin DESC, m.display_name`,
    [bandId]
  );
}

module.exports = {
  getClient,
  ensureSchema,
  queryOne,
  queryAll,
  execute,
  batch,
  generateBandCode,
  getBandById,
  getBandByCode,
  getMembers,
  getMemberPickStats,
};
