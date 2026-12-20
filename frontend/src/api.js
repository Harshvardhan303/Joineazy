const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '');
let token = sessionStorage.getItem('t'); // cleared when the tab closes; JWT itself expires in 2h
let onExpired = () => {};
export const hasToken = () => !!token;
export const setToken = (t) => { token = t; t ? sessionStorage.setItem('t', t) : sessionStorage.removeItem('t'); };
export const onSessionExpired = (fn) => { onExpired = fn; };
export async function api(path, { method = 'GET', body } = {}) {
  let r;
  try {
    r = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }
  if (r.status === 204) return {};
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && token && !path.startsWith('/auth/')) { setToken(null); onExpired(); }
  if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong'), { status: r.status });
  return d;
}
