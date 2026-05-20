const SESSION_KEY = 'bandSetlistSession';

function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setSession(data) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(data));
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

function requireSession() {
  const s = getSession();
  if (!s || !s.bandId || !s.memberId) {
    location.hash = '#/entrar';
    return null;
  }
  return s;
}
