/**
 * Importa listas do projeto setlist (lists/*.json) para uma banda Demo.
 * Uso: npm run migrate
 * Código fixo: DEMOSB
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  getBandByCode,
  queryOne,
  execute,
  batch,
  ensureSchema,
} = require('../server/db');

const LISTS_DIR = path.join(__dirname, '..', '..', 'setlist', 'lists');
const DEMO_CODE = 'DEMOSB';
const DEMO_BAND = 'Demo';

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function loadListFiles() {
  if (!fs.existsSync(LISTS_DIR)) {
    console.error('Pasta não encontrada:', LISTS_DIR);
    process.exit(1);
  }
  return fs
    .readdirSync(LISTS_DIR)
    .filter(f => f.endsWith('.json') && f !== 'default.json')
    .map(f => ({
      file: f,
      data: JSON.parse(fs.readFileSync(path.join(LISTS_DIR, f), 'utf8')),
    }));
}

async function main() {
  await ensureSchema();
  const lists = loadListFiles();
  if (!lists.length) {
    console.log('Nenhuma lista para importar.');
    return;
  }

  let band = await getBandByCode(DEMO_CODE);
  let bandId;

  if (band) {
    bandId = Number(band.id);
    console.log('Banda Demo já existe (código', DEMO_CODE + '). Atualizando votos…');
    await execute(
      'DELETE FROM picks WHERE member_id IN (SELECT id FROM members WHERE band_id = ?)',
      [bandId]
    );
  } else {
    const row = await queryOne('INSERT INTO bands (name, code) VALUES (?, ?) RETURNING id', [
      DEMO_BAND,
      DEMO_CODE,
    ]);
    bandId = Number(row.id);
    console.log('Banda Demo criada. Código:', DEMO_CODE);
  }

  const blocked = new Set();
  const stmts = [];

  for (const { file, data } of lists) {
    const baseName = path.basename(file, '.json');
    const displayName = capitalize(data.name || baseName);
    const idx = lists.findIndex(l => l.file === file);

    await execute(
      'INSERT INTO members (band_id, display_name, is_admin) VALUES (?, ?, ?) ON CONFLICT(band_id, display_name) DO NOTHING',
      [bandId, displayName, idx === 0 ? 1 : 0]
    );

    const member = await queryOne(
      'SELECT id FROM members WHERE band_id = ? AND display_name = ?',
      [bandId, displayName]
    );
    if (!member) throw new Error('Falha ao criar membro: ' + displayName);

    const memberId = Number(member.id);
    const ratings = data.ratings || {};
    const notes = data.notes || {};
    const upsertSql = `
      INSERT INTO picks (member_id, song_pos, rating, note, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(member_id, song_pos) DO UPDATE SET
        rating = excluded.rating,
        note = excluded.note,
        updated_at = datetime('now')
    `;

    for (const [posStr, rating] of Object.entries(ratings)) {
      if (!rating) continue;
      const pos = parseInt(posStr, 10);
      stmts.push({
        sql: upsertSql,
        args: [memberId, pos, rating, notes[posStr] || null],
      });
    }
    for (const [posStr, note] of Object.entries(notes)) {
      const pos = parseInt(posStr, 10);
      if (ratings[posStr] !== undefined || !note) continue;
      stmts.push({ sql: upsertSql, args: [memberId, pos, null, note] });
    }

    (data.hiddenArtists || []).forEach(a => {
      if (a) blocked.add(a);
    });
  }

  if (stmts.length) await batch(stmts);

  for (const artist of blocked) {
    await execute('INSERT OR IGNORE INTO blocked_artists (band_id, artist) VALUES (?, ?)', [
      bandId,
      artist,
    ]);
  }

  console.log('');
  console.log('Migração concluída.');
  console.log(
    '  Integrantes:',
    lists.map(l => capitalize(l.data.name || path.basename(l.file, '.json'))).join(', ')
  );
  console.log('  Artistas bloqueados:', blocked.size);
  console.log('');
  console.log('Abra http://localhost:3456/?code=' + DEMO_CODE + '#/entrar');
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
