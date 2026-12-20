const BASE = import.meta.env.VITE_API_URL || '/api';
let token = sessionStorage.getItem('t'); // cleared when the tab closes; JWT itself expires in 2h
export const hasToken = () => !!token;
export const setToken = (t) => { token = t; t ? sessionStorage.setItem('t', t) : sessionStorage.removeItem('t'); };
export async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  if (r.status === 204) return {};
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong'), { status: r.status });
  return d;
}
