let toastTimer = null;

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(msg, ms) {
  ms = ms || 2000;
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

function copyText(text) {
  navigator.clipboard.writeText(text).then(() => toast('Copiado!')).catch(() => {
    prompt('Copie o link:', text);
  });
}

const THEME_KEY = 'bandSetlistTheme';

function loadTheme() {
  let t = 'dark';
  try {
    t = localStorage.getItem(THEME_KEY) || 'dark';
  } catch (e) {}
  document.documentElement.setAttribute('data-theme', t);
  const btn = document.getElementById('btn-theme');
  if (btn) btn.textContent = t === 'dark' ? '🌙' : '☀️';
}

function toggleTheme() {
  const t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', t);
  const btn = document.getElementById('btn-theme');
  if (btn) btn.textContent = t === 'dark' ? '🌙' : '☀️';
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch (e) {}
}
