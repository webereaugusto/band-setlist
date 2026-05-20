const blockedUi = { search: '' };
let blockedEventsReady = false;

async function renderBlockedPage() {
  const session = getSession();
  if (!session) return;
  if (!SONGS.length) await loadCatalog();
  if (!artistSongCount) buildArtistSongCount();

  await loadBlockedForBand(session.bandId);
  document.getElementById('blocked-count').textContent = globalBlockedArtists.length;

  const q = blockedUi.search.toLowerCase().trim();
  const blockedSet = new Set(globalBlockedArtists);
  const picker = document.getElementById('blocked-picker');
  const list = document.getElementById('blocked-artists-list');

  const candidates = Object.keys(artistSongCount)
    .filter(a => !blockedSet.has(a))
    .filter(a => !q || a.toLowerCase().includes(q))
    .sort((a, b) => a.localeCompare(b, 'pt'))
    .slice(0, 40);

  picker.innerHTML = candidates.length
    ? candidates
        .map(
          (a, i) =>
            '<div class="hide-item"><span class="name">' +
            esc(a) +
            '</span><span class="meta">' +
            artistSongCount[a] +
            ' mús.</span><button type="button" data-block-idx="' +
            i +
            '">Bloquear</button></div>'
        )
        .join('')
    : '<div class="hide-empty">Nenhum artista encontrado</div>';
  picker._candidates = candidates;

  list.innerHTML = globalBlockedArtists.length
    ? globalBlockedArtists
        .map(
          (a, i) =>
            '<div class="hide-item"><span class="name">' +
            esc(a) +
            '</span><span class="meta">' +
            (artistSongCount[a] || 0) +
            ' mús.</span><button type="button" data-unblock-idx="' +
            i +
            '">Desbloquear</button></div>'
        )
        .join('')
    : '<div class="hide-empty">Nenhum artista bloqueado</div>';
}

async function blockArtistGlobal(artist) {
  if (!artist || isArtistBlocked(artist)) return;
  const session = getSession();
  globalBlockedArtists.push(artist);
  globalBlockedArtists.sort((a, b) => a.localeCompare(b, 'pt'));
  await apiSend('PUT', '/api/bands/' + session.bandId + '/blocked-artists', {
    artists: globalBlockedArtists,
  });
  await renderBlockedPage();
  toast('"' + artist + '" bloqueado');
}

async function unblockArtistGlobal(artist) {
  const i = globalBlockedArtists.indexOf(artist);
  if (i < 0) return;
  globalBlockedArtists.splice(i, 1);
  const session = getSession();
  await apiSend('PUT', '/api/bands/' + session.bandId + '/blocked-artists', {
    artists: globalBlockedArtists,
  });
  await renderBlockedPage();
  toast('"' + artist + '" desbloqueado');
}

function setupBlockedEvents() {
  if (blockedEventsReady) return;
  blockedEventsReady = true;
  document.getElementById('blocked-search').oninput = e => {
    blockedUi.search = e.target.value;
    renderBlockedPage();
  };
  document.getElementById('blocked-picker').onclick = e => {
    const btn = e.target.closest('button[data-block-idx]');
    if (!btn) return;
    const picker = document.getElementById('blocked-picker');
    const artist = picker._candidates[parseInt(btn.getAttribute('data-block-idx'), 10)];
    if (artist) blockArtistGlobal(artist).catch(err => toast(err.message, 3000));
  };
  document.getElementById('blocked-artists-list').onclick = e => {
    const btn = e.target.closest('button[data-unblock-idx]');
    if (!btn) return;
    const idx = parseInt(btn.getAttribute('data-unblock-idx'), 10);
    const artist = globalBlockedArtists[idx];
    if (artist) unblockArtistGlobal(artist).catch(err => toast(err.message, 3000));
  };
}

async function initBlocked() {
  if (!getSession()) return;
  setupBlockedEvents();
  await renderBlockedPage();
}
