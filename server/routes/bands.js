const express = require('express');
const {
  generateBandCode,
  getBandById,
  getBandByCode,
  getMemberPickStats,
  queryOne,
  queryAll,
  execute,
  batch,
} = require('../db');

const router = express.Router();

function memberStatus(pickCount) {
  const n = Number(pickCount) || 0;
  if (n === 0) return 'pending';
  if (n < 5) return 'progress';
  return 'done';
}

function mapMemberRow(m) {
  return {
    id: Number(m.id),
    displayName: m.display_name,
    isAdmin: !!m.is_admin,
    pickCount: Number(m.pick_count) || 0,
    chosenCount: Number(m.chosen_count) || 0,
    status: memberStatus(m.pick_count),
  };
}

async function getMemberInBand(bandId, memberId) {
  return queryOne('SELECT * FROM members WHERE id = ? AND band_id = ?', [memberId, bandId]);
}

async function requireAdmin(bandId, actingMemberId) {
  const id = parseInt(actingMemberId, 10);
  if (!id) return null;
  return queryOne(
    'SELECT * FROM members WHERE id = ? AND band_id = ? AND is_admin = 1',
    [id, bandId]
  );
}

function isUniqueError(e) {
  const msg = String(e.message || e);
  return msg.includes('UNIQUE') || msg.includes('unique constraint');
}

router.post('/', async (req, res, next) => {
  try {
    const { bandName, adminName, members } = req.body;
    const name = (bandName || '').trim();
    const admin = (adminName || '').trim();
    if (!name || !admin) {
      return res.status(400).json({ error: 'Nome da banda e do criador são obrigatórios' });
    }

    const extra = (members || [])
      .map(m => String(m).trim())
      .filter(m => m && m.toLowerCase() !== admin.toLowerCase());

    const code = await generateBandCode();
    const bandRow = await queryOne(
      'INSERT INTO bands (name, code) VALUES (?, ?) RETURNING id',
      [name, code]
    );
    const bandId = Number(bandRow.id);

    const stmts = [{ sql: 'INSERT INTO members (band_id, display_name, is_admin) VALUES (?, ?, 1)', args: [bandId, admin] }];
    for (const m of extra) {
      stmts.push({
        sql: 'INSERT INTO members (band_id, display_name, is_admin) VALUES (?, ?, 0)',
        args: [bandId, m],
      });
    }
    try {
      await batch(stmts);
    } catch (e) {
      if (!isUniqueError(e)) throw e;
    }

    const band = await getBandById(bandId);
    const memberRows = await getMemberPickStats(bandId);
    res.status(201).json({
      band,
      members: memberRows.map(m => ({
        id: Number(m.id),
        displayName: m.display_name,
        isAdmin: !!m.is_admin,
        pickCount: Number(m.pick_count) || 0,
        status: memberStatus(m.pick_count),
      })),
    });
  } catch (e) {
    next(e);
  }
});

router.get('/by-code/:code', async (req, res, next) => {
  try {
    const band = await getBandByCode(req.params.code);
    if (!band) return res.status(404).json({ error: 'Banda não encontrada' });
    const members = await getMemberPickStats(band.id);
    res.json({
      band: { id: band.id, name: band.name, code: band.code, createdAt: band.created_at },
      members: members.map(mapMemberRow),
    });
  } catch (e) {
    next(e);
  }
});

router.post('/:bandId/members', async (req, res, next) => {
  try {
    const bandId = parseInt(req.params.bandId, 10);
    const band = await getBandById(bandId);
    if (!band) return res.status(404).json({ error: 'Banda não encontrada' });
    if (!(await requireAdmin(bandId, req.body.actingMemberId))) {
      return res.status(403).json({ error: 'Somente o admin pode adicionar integrantes' });
    }
    const displayName = (req.body.displayName || '').trim();
    if (!displayName) return res.status(400).json({ error: 'Nome obrigatório' });
    try {
      const r = await queryOne(
        'INSERT INTO members (band_id, display_name, is_admin) VALUES (?, ?, 0) RETURNING id',
        [bandId, displayName]
      );
      res.status(201).json({
        id: Number(r.id),
        displayName,
        isAdmin: false,
        pickCount: 0,
        status: 'pending',
      });
    } catch (e) {
      if (isUniqueError(e)) {
        return res.status(409).json({ error: 'Integrante já existe nesta banda' });
      }
      throw e;
    }
  } catch (e) {
    next(e);
  }
});

router.patch('/:bandId/members/:memberId', async (req, res, next) => {
  try {
    const bandId = parseInt(req.params.bandId, 10);
    const memberId = parseInt(req.params.memberId, 10);
    if (!(await getBandById(bandId))) return res.status(404).json({ error: 'Banda não encontrada' });
    if (!(await requireAdmin(bandId, req.body.actingMemberId))) {
      return res.status(403).json({ error: 'Somente o admin pode editar integrantes' });
    }
    const member = await getMemberInBand(bandId, memberId);
    if (!member) return res.status(404).json({ error: 'Integrante não encontrado' });

    const displayName = (req.body.displayName || '').trim();
    if (!displayName) return res.status(400).json({ error: 'Nome obrigatório' });

    try {
      await execute('UPDATE members SET display_name = ? WHERE id = ?', [displayName, memberId]);
    } catch (e) {
      if (isUniqueError(e)) {
        return res.status(409).json({ error: 'Já existe outro integrante com esse nome' });
      }
      throw e;
    }

    const rows = await getMemberPickStats(bandId);
    const row = rows.find(m => Number(m.id) === memberId);
    res.json(mapMemberRow(row));
  } catch (e) {
    next(e);
  }
});

router.delete('/:bandId/members/:memberId', async (req, res, next) => {
  try {
    const bandId = parseInt(req.params.bandId, 10);
    const memberId = parseInt(req.params.memberId, 10);
    if (!(await getBandById(bandId))) return res.status(404).json({ error: 'Banda não encontrada' });
    const actingId = req.body?.actingMemberId ?? req.query.actingMemberId;
    if (!(await requireAdmin(bandId, actingId))) {
      return res.status(403).json({ error: 'Somente o admin pode remover integrantes' });
    }
    const member = await getMemberInBand(bandId, memberId);
    if (!member) return res.status(404).json({ error: 'Integrante não encontrado' });
    if (member.is_admin) {
      return res.status(400).json({ error: 'Não é possível remover o admin da banda' });
    }

    const countRow = await queryOne('SELECT COUNT(*) AS n FROM members WHERE band_id = ?', [bandId]);
    if (Number(countRow.n) <= 1) {
      return res.status(400).json({ error: 'A banda precisa ter pelo menos um integrante' });
    }

    await execute('DELETE FROM members WHERE id = ?', [memberId]);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.get('/:bandId/picks/:memberId', async (req, res, next) => {
  try {
    const bandId = parseInt(req.params.bandId, 10);
    const memberId = parseInt(req.params.memberId, 10);
    const member = await getMemberInBand(bandId, memberId);
    if (!member) return res.status(404).json({ error: 'Integrante não encontrado' });

    const rows = await queryAll(
      'SELECT song_pos, rating, note FROM picks WHERE member_id = ?',
      [memberId]
    );
    const ratings = {};
    const notes = {};
    rows.forEach(r => {
      if (r.rating) ratings[r.song_pos] = r.rating;
      if (r.note) notes[r.song_pos] = r.note;
    });

    const blocked = await queryAll('SELECT artist FROM blocked_artists WHERE band_id = ?', [bandId]);
    res.json({
      ratings,
      notes,
      hiddenArtists: blocked.map(b => b.artist),
      visibleOnly: null,
    });
  } catch (e) {
    next(e);
  }
});

router.put('/:bandId/picks/:memberId', async (req, res, next) => {
  try {
    const bandId = parseInt(req.params.bandId, 10);
    const memberId = parseInt(req.params.memberId, 10);
    const member = await getMemberInBand(bandId, memberId);
    if (!member) return res.status(404).json({ error: 'Integrante não encontrado' });

    const { ratings, notes } = req.body;
    const upsertSql = `
      INSERT INTO picks (member_id, song_pos, rating, note, updated_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(member_id, song_pos) DO UPDATE SET
        rating = excluded.rating,
        note = excluded.note,
        updated_at = datetime('now')
    `;

    const stmts = [];

    if (ratings && typeof ratings === 'object') {
      const ratingKeys = new Set(Object.keys(ratings).map(k => parseInt(k, 10)));
      const existing = await queryAll('SELECT song_pos FROM picks WHERE member_id = ?', [memberId]);
      for (const row of existing) {
        const pos = Number(row.song_pos);
        if (!ratingKeys.has(pos)) {
          const note = notes && notes[pos];
          if (note) {
            stmts.push({ sql: upsertSql, args: [memberId, pos, null, note] });
          } else {
            stmts.push({
              sql: 'DELETE FROM picks WHERE member_id = ? AND song_pos = ?',
              args: [memberId, pos],
            });
          }
        }
      }
      for (const [posStr, rating] of Object.entries(ratings)) {
        const pos = parseInt(posStr, 10);
        const note = notes && notes[posStr] ? notes[posStr] : null;
        if (rating) stmts.push({ sql: upsertSql, args: [memberId, pos, rating, note] });
        else if (note) stmts.push({ sql: upsertSql, args: [memberId, pos, null, note] });
        else {
          stmts.push({
            sql: 'DELETE FROM picks WHERE member_id = ? AND song_pos = ?',
            args: [memberId, pos],
          });
        }
      }
    }

    if (notes && typeof notes === 'object') {
      for (const [posStr, note] of Object.entries(notes)) {
        const pos = parseInt(posStr, 10);
        if (!ratings || ratings[posStr] === undefined) {
          const cur = await queryOne(
            'SELECT rating FROM picks WHERE member_id = ? AND song_pos = ?',
            [memberId, pos]
          );
          if (cur) stmts.push({ sql: upsertSql, args: [memberId, pos, cur.rating, note || null] });
          else if (note) stmts.push({ sql: upsertSql, args: [memberId, pos, null, note] });
        }
      }
    }

    if (stmts.length) await batch(stmts);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.get('/:bandId/consensus', async (req, res, next) => {
  try {
    const bandId = parseInt(req.params.bandId, 10);
    const band = await getBandById(bandId);
    if (!band) return res.status(404).json({ error: 'Banda não encontrada' });

    const rows = await queryAll(
      `SELECT p.song_pos, p.rating, p.note, m.id AS member_id, m.display_name
      FROM picks p
      JOIN members m ON m.id = p.member_id
      WHERE m.band_id = ? AND p.rating IN ('e', 't')
      ORDER BY p.song_pos`,
      [bandId]
    );

    const blockedRows = await queryAll('SELECT artist FROM blocked_artists WHERE band_id = ?', [
      bandId,
    ]);

    res.json({
      bandId,
      picks: rows.map(r => ({
        songPos: Number(r.song_pos),
        rating: r.rating,
        note: r.note,
        memberId: Number(r.member_id),
        memberName: r.display_name,
      })),
      blockedArtists: blockedRows.map(r => r.artist),
    });
  } catch (e) {
    next(e);
  }
});

router.get('/:bandId/blocked-artists', async (req, res, next) => {
  try {
    const bandId = parseInt(req.params.bandId, 10);
    if (!(await getBandById(bandId))) return res.status(404).json({ error: 'Banda não encontrada' });
    const artists = await queryAll(
      'SELECT artist FROM blocked_artists WHERE band_id = ? ORDER BY artist',
      [bandId]
    );
    res.json({ artists: artists.map(a => a.artist) });
  } catch (e) {
    next(e);
  }
});

router.put('/:bandId/blocked-artists', async (req, res, next) => {
  try {
    const bandId = parseInt(req.params.bandId, 10);
    if (!(await getBandById(bandId))) return res.status(404).json({ error: 'Banda não encontrada' });
    const artists = Array.isArray(req.body.artists) ? req.body.artists : [];
    const unique = [...new Set(artists.map(a => String(a).trim()).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, 'pt')
    );

    const stmts = [
      { sql: 'DELETE FROM blocked_artists WHERE band_id = ?', args: [bandId] },
      ...unique.map(a => ({
        sql: 'INSERT INTO blocked_artists (band_id, artist) VALUES (?, ?)',
        args: [bandId, a],
      })),
    ];
    await batch(stmts);
    res.json({ artists: unique });
  } catch (e) {
    next(e);
  }
});

router.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Erro interno' });
});

module.exports = router;
