const consensusUi = {
  memberFilter: 'all',
  statusFilter: 'et',
  matchOnly: false,
  search: '',
};
let consensusEventsReady = false;

function statusAllowed(status, filter) {
  if (filter === 'e') return status === 'e';
  if (filter === 't') return status === 't';
  if (filter === 'et') return status === 'e' || status === 't';
  return false;
}

function buildConsensusRows(picks, blockedSet) {
  const map = new Map();
  picks.forEach(p => {
    if (!statusAllowed(p.rating, consensusUi.statusFilter)) return;
    const song = SONGS.find(s => s.pos === p.songPos);
    if (!song || blockedSet.has(song.artist)) return;
    if (consensusUi.memberFilter !== 'all' && String(p.memberId) !== consensusUi.memberFilter)
      return;
    if (!map.has(p.songPos)) map.set(p.songPos, { song, picks: [] });
    const row = map.get(p.songPos);
    if (!row.picks.some(x => x.memberId === p.memberId)) {
      row.picks.push({
        memberId: p.memberId,
        memberName: p.memberName,
        status: p.rating,
      });
    }
  });
  let rows = Array.from(map.values());
  rows.forEach(r => {
    r.matchCount = r.picks.length;
    r.isMatch = r.matchCount > 1;
  });
  if (consensusUi.matchOnly) rows = rows.filter(r => r.isMatch);
  const q = consensusUi.search.toLowerCase().trim();
  if (q) {
    rows = rows.filter(
      r =>
        r.song.title.toLowerCase().includes(q) ||
        r.song.artist.toLowerCase().includes(q) ||
        r.picks.some(p => p.memberName.toLowerCase().includes(q))
    );
  }
  rows.sort((a, b) => {
    if (b.matchCount !== a.matchCount) return b.matchCount - a.matchCount;
    return a.song.title.localeCompare(b.song.title, 'pt');
  });
  return rows;
}

function renderPickPills(picks) {
  return picks
    .map(p => {
      const cls = p.status === 'e' ? 'pick-e' : 'pick-t';
      const sym = p.status === 'e' ? '✓' : '?';
      return (
        '<span class="pick-pill ' +
        cls +
        '" title="' +
        esc(p.memberName) +
        '">' +
        sym +
        ' ' +
        esc(p.memberName) +
        '</span>'
      );
    })
    .join('');
}

async function refreshConsensus() {
  const session = getSession();
  if (!session) return;
  const summary = document.getElementById('consensus-summary');
  const list = document.getElementById('consensus-list');
  const memberSel = document.getElementById('consensus-member-filter');

  if (!SONGS.length) await loadCatalog();

  try {
    const data = await apiGet('/api/bands/' + session.bandId + '/consensus');
    const blockedSet = new Set(data.blockedArtists || []);

    if (memberSel) {
      const band = await apiGet('/api/bands/by-code/' + session.code);
      const prev = consensusUi.memberFilter;
      memberSel.innerHTML =
        '<option value="all">Todos os integrantes</option>' +
        band.members
          .map(
            m =>
              '<option value="' +
              m.id +
              '">' +
              esc(m.displayName) +
              '</option>'
          )
          .join('');
      memberSel.value = band.members.some(m => String(m.id) === prev) ? prev : 'all';
      consensusUi.memberFilter = memberSel.value;
    }

    const rows = buildConsensusRows(data.picks, blockedSet);
    const matches = rows.filter(r => r.isMatch).length;

    summary.innerHTML =
      '<div class="consensus-stats">' +
      '<span class="cstat"><strong>' +
      rows.length +
      '</strong> músicas</span>' +
      '<span class="cstat match"><strong>' +
      matches +
      '</strong> matches</span>' +
      '</div>';

    if (!rows.length) {
      list.innerHTML = '<div class="view-empty">Nenhum resultado com os filtros atuais.</div>';
      return;
    }

    list.innerHTML = rows
      .map(
        r =>
          '<div class="consensus-row' +
          (r.isMatch ? ' is-match' : '') +
          '">' +
          '<div class="cr-main">' +
          '<div class="cr-title">' +
          esc(r.song.title) +
          '</div>' +
          '<div class="cr-artist">' +
          esc(r.song.artist) +
          '</div>' +
          '<div class="cr-picks">' +
          renderPickPills(r.picks) +
          '</div></div>' +
          '<div class="cr-side">' +
          (r.isMatch
            ? '<span class="match-badge">⚡ Match · ' + r.matchCount + '</span>'
            : '<span class="solo-badge">1 pessoa</span>') +
          '<a class="cr-link" href="' +
          esc(r.song.url) +
          '" target="_blank" rel="noopener">Cifra ↗</a>' +
          '</div></div>'
      )
      .join('');
  } catch (e) {
    summary.innerHTML =
      '<p class="view-empty" style="color:var(--red)">' + esc(e.message) + '</p>';
    list.innerHTML = '';
  }
}

function setupConsensusEvents() {
  if (consensusEventsReady) return;
  consensusEventsReady = true;
  document.getElementById('consensus-member-filter').onchange = e => {
    consensusUi.memberFilter = e.target.value;
    refreshConsensus();
  };
  document.getElementById('consensus-status-filter').onchange = e => {
    consensusUi.statusFilter = e.target.value;
    refreshConsensus();
  };
  document.getElementById('consensus-match-only').onchange = e => {
    consensusUi.matchOnly = e.target.checked;
    refreshConsensus();
  };
  document.getElementById('consensus-search').oninput = e => {
    consensusUi.search = e.target.value;
    refreshConsensus();
  };
  document.getElementById('consensus-refresh').onclick = () => refreshConsensus();
}

async function initConsensus() {
  if (!getSession()) return;
  setupConsensusEvents();
  await refreshConsensus();
}
