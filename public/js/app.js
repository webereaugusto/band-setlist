/* Router e fluxos: home, criar, entrar, painel */

let catalogLoaded = false;

function parseHash() {
  const h = (location.hash || '#/').slice(1);
  const parts = h.replace(/^\//, '').split('/').filter(Boolean);
  return { parts };
}

function navigate(hash) {
  location.hash = hash;
}

function getInviteCode() {
  const fromSearch = new URLSearchParams(location.search).get('code');
  if (fromSearch) return fromSearch.toUpperCase().trim();
  const hash = location.hash;
  const q = hash.indexOf('?');
  if (q >= 0) {
    const fromHash = new URLSearchParams(hash.slice(q + 1)).get('code');
    if (fromHash) return fromHash.toUpperCase().trim();
  }
  return null;
}

function inviteUrl(code) {
  return location.origin + location.pathname + '?code=' + code + '#/entrar';
}

function showRoute(name) {
  document.querySelectorAll('.route').forEach(el => {
    el.classList.toggle('active', el.id === 'route-' + name);
  });
  const showNav = ['picker', 'consensus', 'blocked', 'panel'].includes(name);
  document.getElementById('app-nav').style.display = showNav ? 'flex' : 'none';
  document.getElementById('header').style.display = showNav ? 'flex' : 'none';
  document.querySelectorAll('.nav-btn').forEach(btn => {
    const v = btn.getAttribute('data-nav');
    btn.classList.toggle('active', v === name);
  });
}

async function ensureCatalog() {
  if (!catalogLoaded) {
    await loadCatalog();
    catalogLoaded = true;
  }
}

async function route() {
  const { parts } = parseHash();
  const root = parts[0] || 'home';

  if (root === 'home') {
    showRoute('home');
    return;
  }
  if (root === 'criar') {
    showRoute('criar');
    return;
  }
  if (root === 'entrar') {
    showRoute('entrar');
    setupEntrarPage();
    return;
  }
  if (root === 'b' && parts[1]) {
    await renderPanel(parts[1].toUpperCase());
    showRoute('panel');
    return;
  }
  if (root === 'picker') {
    showRoute('picker');
    await ensureCatalog();
    await initPicker();
    return;
  }
  if (root === 'consenso') {
    showRoute('consensus');
    await ensureCatalog();
    await initConsensus();
    return;
  }
  if (root === 'bloqueadas') {
    showRoute('blocked');
    await ensureCatalog();
    await initBlocked();
    return;
  }
  navigate('#/');
}

/* --- Home --- */
function initHome() {
  document.getElementById('btn-go-create').onclick = () => navigate('#/criar');
  document.getElementById('btn-go-join').onclick = () => navigate('#/entrar');
}

/* --- Criar banda --- */
let createMembers = [];

function renderCreateMemberInputs() {
  const wrap = document.getElementById('create-members-list');
  wrap.innerHTML = createMembers
    .map(
      (name, i) =>
        '<div class="form-group" style="display:flex;gap:8px;align-items:center">' +
        '<input type="text" value="' +
        esc(name) +
        '" data-idx="' +
        i +
        '" class="member-input" placeholder="Nome do integrante">' +
        '<button type="button" class="bbar-btn" data-remove="' +
        i +
        '">✕</button></div>'
    )
    .join('');
  wrap.querySelectorAll('.member-input').forEach(inp => {
    inp.oninput = () => {
      createMembers[parseInt(inp.getAttribute('data-idx'), 10)] = inp.value;
    };
  });
  wrap.querySelectorAll('[data-remove]').forEach(btn => {
    btn.onclick = () => {
      createMembers.splice(parseInt(btn.getAttribute('data-remove'), 10), 1);
      renderCreateMemberInputs();
    };
  });
}

function initCreate() {
  createMembers = [''];
  renderCreateMemberInputs();
  document.getElementById('btn-add-member').onclick = () => {
    createMembers.push('');
    renderCreateMemberInputs();
  };
  document.getElementById('form-create').onsubmit = async e => {
    e.preventDefault();
    const bandName = document.getElementById('create-band-name').value.trim();
    const adminName = document.getElementById('create-admin-name').value.trim();
    const members = createMembers.map(m => m.trim()).filter(Boolean);
    if (!bandName || !adminName) {
      toast('Preencha nome da banda e seu nome', 3000);
      return;
    }
    try {
      const data = await apiSend('POST', '/api/bands', {
        bandName,
        adminName,
        members,
      });
      const admin = data.members.find(m => m.isAdmin);
      setSession({
        bandId: data.band.id,
        code: data.band.code,
        bandName: data.band.name,
        memberId: admin.id,
        memberName: admin.displayName,
        isAdmin: true,
      });
      toast('Banda criada! Código: ' + data.band.code, 3500);
      navigate('#/b/' + data.band.code);
    } catch (err) {
      toast(err.message, 3000);
    }
  };
}

/* --- Entrar --- */
let joinBandData = null;

function isJoinInviteLink() {
  return !!getInviteCode();
}

function setJoinInviteMode(invite) {
  const form = document.getElementById('form-join');
  const sub = document.getElementById('join-sub');
  const title = document.getElementById('join-title');
  const wrap = document.getElementById('join-members');
  if (form) form.classList.toggle('join-form-hidden', invite);
  if (wrap) wrap.classList.toggle('join-members-only', invite);
  if (invite) {
    if (sub) sub.textContent = 'Toque no seu nome para entrar.';
    if (title) title.textContent = 'Quem é você?';
  } else {
    if (sub) sub.textContent = 'Passo 1: digite o código que a banda compartilhou.';
    if (title) title.textContent = 'Entrar na banda';
    if (wrap) wrap.hidden = true;
  }
}

function setupEntrarPage() {
  const codeFromUrl = getInviteCode();
  const codeInput = document.getElementById('join-code');
  if (codeFromUrl) {
    setJoinInviteMode(true);
    if (codeInput) codeInput.value = codeFromUrl;
    loadJoinMembers(codeFromUrl, true);
  } else {
    setJoinInviteMode(false);
    if (codeInput) codeInput.value = '';
  }
}

async function loadJoinMembers(code, fromInvite) {
  fromInvite = fromInvite === true || isJoinInviteLink();
  const wrap = document.getElementById('join-members');
  const sub = document.getElementById('join-sub');
  wrap.hidden = false;
  wrap.innerHTML = '<p class="view-loading">Carregando…</p>';
  if (sub && !fromInvite) sub.textContent = 'Passo 2: toque no seu nome para entrar.';
  try {
    joinBandData = await apiGet('/api/bands/by-code/' + encodeURIComponent(code.trim()));
    const chips = joinBandData.members
      .map(
        m =>
          '<button type="button" class="join-member-chip' +
          (m.isAdmin ? ' admin' : '') +
          '" data-member-id="' +
          m.id +
          '">' +
          '<span class="join-chip-name">' +
          esc(m.displayName) +
          (m.isAdmin ? ' ★' : '') +
          '</span>' +
          '<span class="join-chip-action">Sou eu →</span>' +
          '</button>'
      )
      .join('');
    const banner = fromInvite
      ? '<div class="join-pick-banner">' +
        '<h3 class="join-pick-title">👆 Toque no seu nome</h3>' +
        '<p class="join-pick-hint">Você está entrando em <strong>' +
        esc(joinBandData.band.name) +
        '</strong>. Escolha seu nome na lista.</p>' +
        '</div>'
      : '<div class="join-pick-banner">' +
        '<p class="join-pick-step">Passo 2 de 2</p>' +
        '<h3 class="join-pick-title">👆 Toque no seu nome</h3>' +
        '<p class="join-pick-hint">Escolha <strong>quem você é</strong> na lista abaixo para abrir suas escolhas.</p>' +
        '<p class="join-pick-band">Banda: ' +
        esc(joinBandData.band.name) +
        '</p>' +
        '</div>';
    wrap.innerHTML = banner + '<div class="join-member-list">' + chips + '</div>';
    wrap.querySelectorAll('[data-member-id]').forEach(btn => {
      btn.onclick = () => {
        const id = parseInt(btn.getAttribute('data-member-id'), 10);
        const member = joinBandData.members.find(m => m.id === id);
        setSession({
          bandId: joinBandData.band.id,
          code: joinBandData.band.code,
          bandName: joinBandData.band.name,
          memberId: member.id,
          memberName: member.displayName,
          isAdmin: member.isAdmin,
        });
        toast('Olá, ' + member.displayName + '!');
        navigate('#/picker');
      };
    });
  } catch (e) {
    wrap.innerHTML = '<p class="view-empty">' + esc(e.message) + '</p>';
    if (sub) {
      sub.textContent = fromInvite
        ? 'Link inválido ou banda não encontrada.'
        : 'Não foi possível carregar a banda. Confira o código.';
    }
    if (fromInvite) setJoinInviteMode(true);
  }
}

function initJoin() {
  document.getElementById('form-join').onsubmit = e => {
    e.preventDefault();
    const code = document.getElementById('join-code').value.trim();
    if (!code) return;
    setJoinInviteMode(false);
    loadJoinMembers(code, false);
  };
  document.getElementById('join-code').addEventListener('input', () => {
    if (isJoinInviteLink()) return;
    const wrap = document.getElementById('join-members');
    if (wrap) wrap.hidden = true;
    setJoinInviteMode(false);
  });
}

/* --- Painel --- */
function memberStatusLabel(m) {
  if (m.status === 'done') return 'Pronto';
  if (m.status === 'progress') return 'Em andamento';
  return 'Não começou';
}

function renderPanelMemberRows(members, canManage) {
  if (!canManage) {
    return members
      .map(
        m =>
          '<div class="member-list-row">' +
          '<span><span class="status-dot ' +
          m.status +
          '"></span>' +
          esc(m.displayName) +
          (m.isAdmin ? ' <small>(admin)</small>' : '') +
          '</span>' +
          '<span style="color:var(--text3)">' +
          memberStatusLabel(m) +
          ' · ' +
          m.pickCount +
          ' mús.</span>' +
          '</div>'
      )
      .join('');
  }
  return members
    .map(m => {
      const meta =
        memberStatusLabel(m) + ' · ' + m.pickCount + ' mús.' + (m.isAdmin ? ' · admin' : '');
      const removeBtn = m.isAdmin
        ? ''
        : '<button type="button" class="btn-remove" data-remove-member="' +
          m.id +
          '">🗑</button>';
      return (
        '<div class="member-edit-row">' +
        '<input type="text" value="' +
        esc(m.displayName) +
        '" data-member-name="' +
        m.id +
        '">' +
        '<div class="member-edit-actions">' +
        '<button type="button" class="btn-save" data-save-member="' +
        m.id +
        '">Salvar</button>' +
        removeBtn +
        '</div>' +
        '<span class="member-meta"><span class="status-dot ' +
        m.status +
        '"></span> ' +
        esc(meta) +
        '</span></motion>'
      );
    })
    .join('');
}

function setupPanelMemberEvents(bandId, code) {
  const session = getSession();
  if (!session?.isAdmin) return;
  const wrap = document.getElementById('panel-members');
  const actingMemberId = session.memberId;

  wrap.querySelectorAll('[data-save-member]').forEach(btn => {
    btn.onclick = async () => {
      const memberId = parseInt(btn.getAttribute('data-save-member'), 10);
      const input = wrap.querySelector('[data-member-name="' + memberId + '"]');
      const displayName = input.value.trim();
      if (!displayName) {
        toast('Nome não pode ficar vazio', 2500);
        return;
      }
      try {
        const updated = await apiSend('PATCH', '/api/bands/' + bandId + '/members/' + memberId, {
          displayName,
          actingMemberId,
        });
        toast('Nome atualizado');
        if (session.memberId === memberId) {
          setSession({ ...session, memberName: updated.displayName });
        }
        await renderPanel(code);
      } catch (e) {
        toast(e.message, 3000);
      }
    };
  });

  wrap.querySelectorAll('[data-remove-member]').forEach(btn => {
    btn.onclick = async () => {
      const memberId = parseInt(btn.getAttribute('data-remove-member'), 10);
      const input = wrap.querySelector('[data-member-name="' + memberId + '"]');
      const name = input ? input.value : 'integrante';
      if (!confirm('Remover "' + name + '"? Os votos serão apagados.')) return;
      try {
        await apiDelete('/api/bands/' + bandId + '/members/' + memberId, { actingMemberId });
        toast('Integrante removido');
        await renderPanel(code);
      } catch (e) {
        toast(e.message, 3000);
      }
    };
  });

  const addBtn = document.getElementById('btn-add-panel-member');
  const addInput = document.getElementById('panel-new-member-name');
  if (!addBtn || !addInput) return;
  const doAdd = async () => {
    const displayName = addInput.value.trim();
    if (!displayName) {
      toast('Digite o nome', 2500);
      return;
    }
    try {
      await apiSend('POST', '/api/bands/' + bandId + '/members', { displayName, actingMemberId });
      addInput.value = '';
      toast('Integrante adicionado');
      await renderPanel(code);
    } catch (e) {
      toast(e.message, 3000);
    }
  };
  addBtn.onclick = doAdd;
  addInput.onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      doAdd();
    }
  };
}

async function renderPanel(code) {
  const wrap = document.getElementById('panel-content');
  wrap.innerHTML = '<p class="view-loading">Carregando…</p>';
  try {
    const data = await apiGet('/api/bands/by-code/' + encodeURIComponent(code));
    const link = inviteUrl(data.band.code);
    const session = getSession();
    const canManage =
      session && session.code === data.band.code && session.isAdmin && session.bandId === data.band.id;

    const membersBlock =
      '<h3 style="margin:20px 0 10px;font-size:14px">Integrantes</h3>' +
      (canManage
        ? '<p class="panel-hint">Como admin: renomeie, adicione ou remova integrantes (o admin não pode ser removido).</p>'
        : '') +
      '<div id="panel-members">' +
      renderPanelMemberRows(data.members, canManage) +
      '</div>' +
      (canManage
        ? '<div class="panel-add-member"><input type="text" id="panel-new-member-name" placeholder="Novo integrante"><button type="button" id="btn-add-panel-member">＋ Adicionar</button></div>'
        : '');

    wrap.innerHTML =
      '<div class="code-box">' +
      esc(data.band.code) +
      '</div>' +
      '<p class="sub" style="text-align:center;margin-bottom:16px">' +
      esc(data.band.name) +
      '</p>' +
      '<button type="button" class="btn-lg ghost" id="btn-copy-invite">📋 Copiar link de convite</button>' +
      membersBlock +
      '<div style="display:flex;flex-direction:column;gap:8px;margin-top:20px">' +
      '<button type="button" class="btn-lg primary" id="btn-go-picker">🎸 Minhas escolhas</button>' +
      '<button type="button" class="btn-lg ghost" id="btn-go-consensus">🤝 Ver consenso / matches</button>' +
      '<button type="button" class="btn-lg ghost" id="btn-go-blocked">🚫 Artistas bloqueados</button>' +
      '</div>';

    if (canManage) setupPanelMemberEvents(data.band.id, code);

    document.getElementById('btn-copy-invite').onclick = () => copyText(link);
    document.getElementById('btn-go-picker').onclick = () => {
      if (!getSession()) {
        toast('Entre com seu nome primeiro', 2500);
        navigate('#/entrar');
        location.search = '?code=' + data.band.code;
        return;
      }
      navigate('#/picker');
    };
    document.getElementById('btn-go-consensus').onclick = () => navigate('#/consenso');
    document.getElementById('btn-go-blocked').onclick = () => navigate('#/bloqueadas');
  } catch (e) {
    wrap.innerHTML = '<p class="view-empty">' + esc(e.message) + '</p>';
  }
}

function initNav() {
  document.querySelectorAll('[data-nav]').forEach(btn => {
    btn.onclick = () => {
      const dest = btn.getAttribute('data-nav');
      if (dest === 'panel') {
        const s = getSession();
        if (s) navigate('#/b/' + s.code);
        else toast('Entre com código da banda', 2500);
        return;
      }
      navigate('#/' + dest);
    };
  });
}

async function boot() {
  loadTheme();
  initHome();
  initCreate();
  initJoin();
  initNav();
  document.getElementById('btn-theme').onclick = toggleTheme;

  window.addEventListener('hashchange', () => route());

  try {
    await loadCatalog();
    catalogLoaded = true;
  } catch (e) {
    document.getElementById('server-warn').classList.add('show');
    document.getElementById('server-warn').textContent =
      'Servidor offline — execute npm start na pasta band-setlist';
  }

  await route();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
