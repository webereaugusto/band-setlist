/* Picker — escolha de músicas por integrante */
let SONGS = [];
let db = { ratings: {}, notes: {}, history: [] };
let globalBlockedArtists = [];
let ui = { filter: 'all', search: '', sort: 'pos', page: 0, pageSize: 50, focusedIdx: -1 };
let quickIdx = 0;
let quickList = [];
let noteTargetPos = null;
let saveTimer = null;
let artistSongCount = null;
let pickerEventsReady = false;

async function loadCatalog() {
  const data = await apiGet('/api/catalog');
  SONGS = data.songs || [];
  if (!SONGS.length) throw new Error('Catálogo vazio');
}

async function loadMemberPicks(session) {
  const data = await apiGet(
    '/api/bands/' + session.bandId + '/picks/' + session.memberId
  );
  db.ratings = data.ratings || {};
  db.notes = data.notes || {};
  db.history = [];
  globalBlockedArtists = data.hiddenArtists || [];
}

async function loadBlockedForBand(bandId) {
  const data = await apiGet('/api/bands/' + bandId + '/blocked-artists');
  globalBlockedArtists = data.artists || [];
}

function buildArtistSongCount() {
  artistSongCount = {};
  SONGS.forEach(s => {
    artistSongCount[s.artist] = (artistSongCount[s.artist] || 0) + 1;
  });
}

function isArtistBlocked(artist) {
  return globalBlockedArtists.indexOf(artist) >= 0;
}

function visibleSongs() {
  return SONGS.filter(s => !isArtistBlocked(s.artist));
}

function getFiltered() {
  const q = ui.search;
  let list = visibleSongs().filter(s => {
    const text = q
      ? s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q)
      : true;
    const f =
      ui.filter === 'all'
        ? true
        : ui.filter === 'unrated'
          ? !db.ratings[s.pos]
          : db.ratings[s.pos] === ui.filter;
    return text && f;
  });
  const ord = { e: 0, t: 1, j: 2 };
  if (ui.sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title, 'pt'));
  else if (ui.sort === 'artist')
    list.sort((a, b) => a.artist.localeCompare(b.artist, 'pt') || a.pos - b.pos);
  else if (ui.sort === 'status')
    list.sort((a, b) => {
      const ra = db.ratings[a.pos],
        rb = db.ratings[b.pos];
      return (ra in ord ? ord[ra] : 3) - (rb in ord ? ord[rb] : 3) || a.pos - b.pos;
    });
  else if (ui.sort === 'unrated')
    list.sort(
      (a, b) =>
        (!db.ratings[a.pos] ? 0 : 1) - (!db.ratings[b.pos] ? 0 : 1) || a.pos - b.pos
    );
  else list.sort((a, b) => a.pos - b.pos);
  return list;
}

function dbSave() {
  const session = getSession();
  if (!session) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    apiSend('PUT', '/api/bands/' + session.bandId + '/picks/' + session.memberId, {
      ratings: db.ratings,
      notes: db.notes,
    }).catch(e => {
      console.error(e);
      toast('Erro ao salvar: ' + e.message, 3500);
    });
  }, 600);
}

function renderPickerHeader(session) {
  const el = document.getElementById('picker-user-bar');
  if (el) {
    el.innerHTML =
      'Você: <strong>' +
      esc(session.memberName) +
      '</strong> · Banda <strong>' +
      esc(session.bandName) +
      '</strong>';
  }
}

function renderPicker() {
  const visible = visibleSongs();
  const visiblePos = new Set(visible.map(s => s.pos));
  const cE = Object.keys(db.ratings).filter(
    p => visiblePos.has(+p) && db.ratings[p] === 'e'
  ).length;
  const cT = Object.keys(db.ratings).filter(
    p => visiblePos.has(+p) && db.ratings[p] === 't'
  ).length;
  const cJ = Object.keys(db.ratings).filter(
    p => visiblePos.has(+p) && db.ratings[p] === 'j'
  ).length;
  const rated = cE + cT + cJ;
  const total = visible.length;
  const pct = total ? Math.round((rated / total) * 100) : 0;
  document.getElementById('progress-bar').style.width = pct + '%';
  document.getElementById('header-stats').innerHTML =
    '<span class="hstat e">✓ ' +
    cE +
    '</span><span class="hstat t">? ' +
    cT +
    '</span><span class="hstat j">✗ ' +
    cJ +
    '</span><span class="hstat u">' +
    (total - rated) +
    ' pend.</span>';
  document.getElementById('undo-btn').className =
    'bbar-btn' + (db.history.length > 0 ? ' active' : '');

  const counts = { all: visible.length, unrated: 0, e: 0, t: 0, j: 0 };
  visible.forEach(s => {
    const r = db.ratings[s.pos];
    if (!r) counts.unrated++;
    else counts[r] = (counts[r] || 0) + 1;
  });
  const tabs = [
    { k: 'all', label: 'Todas', n: counts.all },
    { k: 'unrated', label: 'Pendentes', n: counts.unrated },
    { k: 'e', label: 'Escolhidas', n: counts.e },
    { k: 't', label: 'Talvez', n: counts.t },
    { k: 'j', label: 'Jamais', n: counts.j },
  ];
  document.getElementById('filter-tabs').innerHTML = tabs
    .map(
      t =>
        '<button class="tab' +
        (ui.filter === t.k ? ' active' : '') +
        '" data-filter="' +
        t.k +
        '">' +
        t.label +
        ' <strong>' +
        t.n +
        '</strong></button>'
    )
    .join('');

  const filtered = getFiltered();
  const totalPages = Math.max(1, Math.ceil(filtered.length / ui.pageSize));
  if (ui.page >= totalPages) ui.page = totalPages - 1;
  const slice = filtered.slice(ui.page * ui.pageSize, (ui.page + 1) * ui.pageSize);
  const wrap = document.getElementById('list-wrap');
  if (!slice.length) {
    wrap.innerHTML = '<div id="empty-msg">Nenhuma música encontrada</div>';
    document.getElementById('pager').innerHTML = '';
    return;
  }
  const startIdx = ui.page * ui.pageSize;
  wrap.innerHTML = slice
    .map((s, i) => {
      const r = db.ratings[s.pos];
      const n = db.notes[s.pos];
      const idx = startIdx + i;
      const focused = idx === ui.focusedIdx;
      const rClass = r ? ' rated-' + r : '';
      const pillTxt =
        r === 'e' ? '✓ Escolhida' : r === 't' ? '? Talvez' : r === 'j' ? '✗ Jamais' : '';
      const pill = r
        ? '<span class="status-pill sp-' + r + '">' + pillTxt + '</span>'
        : '<span style="color:var(--text3);font-size:11px">—</span>';
      return (
        '<div class="song-row' +
        rClass +
        (focused ? ' focused' : '') +
        '" data-idx="' +
        idx +
        '" data-pos="' +
        s.pos +
        '">' +
        '<div class="song-pos">' +
        s.pos +
        '</div>' +
        '<div class="song-info">' +
        '<div class="song-title"><a href="' +
        esc(s.url) +
        '" target="_blank" rel="noopener" data-link="1">' +
        esc(s.title) +
        '</a></div>' +
        '<div class="song-artist-row">' +
        '<div class="song-artist">' +
        esc(s.artist) +
        '</div>' +
        '<button type="button" class="btn-hide-artist" data-pos="' +
        s.pos +
        '" title="Bloquear artista na banda">⊘</button>' +
        '</div>' +
        '</div>' +
        '<div class="song-status">' +
        pill +
        '</div>' +
        '<div class="song-actions">' +
        '<button class="btn-rate' +
        (r === 'e' ? ' r-e' : '') +
        '" data-rate="e" data-pos="' +
        s.pos +
        '">✓</button>' +
        '<button class="btn-rate' +
        (r === 't' ? ' r-t' : '') +
        '" data-rate="t" data-pos="' +
        s.pos +
        '">?</button>' +
        '<button class="btn-rate' +
        (r === 'j' ? ' r-j' : '') +
        '" data-rate="j" data-pos="' +
        s.pos +
        '">✗</button>' +
        '<button class="btn-note' +
        (n ? ' has-note' : '') +
        '" data-note="' +
        s.pos +
        '">📝</button>' +
        '</div></div>'
      );
    })
    .join('');

  const pg = document.getElementById('pager');
  if (totalPages <= 1) {
    pg.innerHTML = '';
    return;
  }
  pg.innerHTML =
    '<button data-page="0" ' +
    (ui.page === 0 ? 'disabled' : '') +
    '>«</button>' +
    '<button data-page="' +
    (ui.page - 1) +
    '" ' +
    (ui.page === 0 ? 'disabled' : '') +
    '>‹</button>' +
    '<span class="page-info">' +
    (ui.page + 1) +
    ' / ' +
    totalPages +
    '</span>' +
    '<button data-page="' +
    (ui.page + 1) +
    '" ' +
    (ui.page >= totalPages - 1 ? 'disabled' : '') +
    '>›</button>' +
    '<button data-page="' +
    (totalPages - 1) +
    '" ' +
    (ui.page >= totalPages - 1 ? 'disabled' : '') +
    '>»</button>';
}

function rate(pos, val) {
  const prev = db.ratings[pos];
  if (prev === val) {
    delete db.ratings[pos];
    db.history.push({ pos, from: val, to: null });
  } else {
    db.history.push({ pos, from: prev || null, to: val });
    db.ratings[pos] = val;
  }
  if (db.history.length > 100) db.history.shift();
  dbSave();
  renderPicker();
}

function undo() {
  if (!db.history.length) return;
  const h = db.history.pop();
  if (h.from === null) delete db.ratings[h.pos];
  else db.ratings[h.pos] = h.from;
  dbSave();
  renderPicker();
  toast('Desfeito');
}

async function blockArtistFromSong(pos) {
  const song = SONGS.find(s => s.pos === pos);
  if (!song || isArtistBlocked(song.artist)) return;
  const session = getSession();
  globalBlockedArtists.push(song.artist);
  globalBlockedArtists.sort((a, b) => a.localeCompare(b, 'pt'));
  await apiSend('PUT', '/api/bands/' + session.bandId + '/blocked-artists', {
    artists: globalBlockedArtists,
  });
  renderPicker();
  toast('"' + song.artist + '" bloqueado na banda');
}

function openNoteModal(pos) {
  const song = SONGS.find(s => s.pos === pos);
  if (!song) return;
  noteTargetPos = pos;
  document.getElementById('note-song-label').textContent =
    song.title + ' — ' + song.artist;
  document.getElementById('note-input').value = db.notes[pos] || '';
  document.getElementById('note-overlay').classList.add('open');
}

function closeNoteModal() {
  document.getElementById('note-overlay').classList.remove('open');
  noteTargetPos = null;
}

function saveNote() {
  if (noteTargetPos == null) return;
  const v = document.getElementById('note-input').value.trim();
  if (v) db.notes[noteTargetPos] = v;
  else delete db.notes[noteTargetPos];
  dbSave();
  closeNoteModal();
  renderPicker();
}

function openQuickMode() {
  quickList = visibleSongs().filter(s => !db.ratings[s.pos]);
  if (!quickList.length) {
    toast('Todas avaliadas!', 2500);
    return;
  }
  quickIdx = 0;
  document.getElementById('quick-overlay').classList.add('open');
  renderQuick();
}

function closeQuickMode() {
  document.getElementById('quick-overlay').classList.remove('open');
  renderPicker();
}

function renderQuick() {
  if (quickIdx >= quickList.length) {
    closeQuickMode();
    toast('Modo rápido concluído!', 3000);
    return;
  }
  const s = quickList[quickIdx];
  document.getElementById('quick-pos').textContent = '#' + s.pos;
  document.getElementById('quick-progress').textContent =
    quickIdx + 1 + ' de ' + quickList.length;
  document.getElementById('quick-title').textContent = s.title;
  document.getElementById('quick-artist').textContent = s.artist;
}

function quickRate(val) {
  const s = quickList[quickIdx];
  if (!s) return;
  rate(s.pos, val);
  quickIdx++;
  renderQuick();
}

async function initPicker() {
  const session = requireSession();
  if (!session) return;
  if (!SONGS.length) await loadCatalog();
  await loadMemberPicks(session);
  buildArtistSongCount();
  renderPickerHeader(session);
  renderPicker();
  setupPickerEvents();
}

function setupPickerEvents() {
  if (pickerEventsReady) return;
  pickerEventsReady = true;
  document.getElementById('search').oninput = e => {
    ui.search = e.target.value.toLowerCase().trim();
    ui.page = 0;
    ui.focusedIdx = -1;
    renderPicker();
  };
  document.getElementById('sort-select').onchange = e => {
    ui.sort = e.target.value;
    ui.page = 0;
    renderPicker();
  };
  document.getElementById('filter-tabs').onclick = e => {
    const btn = e.target.closest('.tab');
    if (btn) {
      ui.filter = btn.getAttribute('data-filter');
      ui.page = 0;
      renderPicker();
    }
  };
  document.getElementById('list-wrap').onclick = e => {
    if (e.target.closest('[data-link]')) return;
    const hideBtn = e.target.closest('.btn-hide-artist');
    if (hideBtn) {
      e.stopPropagation();
      blockArtistFromSong(parseInt(hideBtn.getAttribute('data-pos'), 10)).catch(err =>
        toast(err.message, 3000)
      );
      return;
    }
    const rateBtn = e.target.closest('.btn-rate');
    if (rateBtn) {
      e.stopPropagation();
      rate(parseInt(rateBtn.getAttribute('data-pos'), 10), rateBtn.getAttribute('data-rate'));
      return;
    }
    const noteBtn = e.target.closest('.btn-note');
    if (noteBtn) {
      e.stopPropagation();
      openNoteModal(parseInt(noteBtn.getAttribute('data-note'), 10));
    }
  };
  document.getElementById('pager').onclick = e => {
    const btn = e.target.closest('button[data-page]');
    if (btn && !btn.disabled) {
      ui.page = parseInt(btn.getAttribute('data-page'), 10);
      renderPicker();
    }
  };
  document.getElementById('quick-mode-btn').onclick = openQuickMode;
  document.getElementById('quick-close').onclick = closeQuickMode;
  document.getElementById('qbtn-e').onclick = () => quickRate('e');
  document.getElementById('qbtn-t').onclick = () => quickRate('t');
  document.getElementById('qbtn-j').onclick = () => quickRate('j');
  document.getElementById('undo-btn').onclick = undo;
  document.getElementById('close-note').onclick = closeNoteModal;
  document.getElementById('cancel-note').onclick = closeNoteModal;
  document.getElementById('save-note').onclick = saveNote;
  document.getElementById('clear-note').onclick = () => {
    document.getElementById('note-input').value = '';
    saveNote();
  };
}
