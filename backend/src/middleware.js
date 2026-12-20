import jwt from 'jsonwebtoken';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const parse = (schema, data) => {
  const r = schema.safeParse(data);
  if (!r.success) throw new HttpError(400, r.error.issues[0].message);
  return r.data;
};
export const sign = (u) =>
  jwt.sign({ sub: u.id, role: u.role }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '2h', issuer: 'handin' });

// Short-lived, single-purpose token that proves the student passed step 1 of confirmation.
export const signConfirm = (claims) =>
  jwt.sign({ ...claims, purpose: 'confirm' }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '2m', issuer: 'handin-confirm' });
export const verifyConfirm = (t) =>
  jwt.verify(t, process.env.JWT_SECRET, { algorithms: ['HS256'], issuer: 'handin-confirm' });

export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return res.status(401).json({ error: 'Sign in required' });
  try {
    const p = jwt.verify(h.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'], issuer: 'handin' });
    req.user = { id: p.sub, role: p.role };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Sign in again.' });
  }
}
export const requireRole = (role) => (req, res, next) =>
  req.user?.role === role ? next() : res.status(403).json({ error: 'You do not have access to this' });
