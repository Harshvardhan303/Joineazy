import { readFileSync } from 'node:fs';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { q } from '../db.js';
import { HttpError, parse, sign, requireAuth } from '../middleware.js';

const r = Router();
const authLimit = rateLimit({ windowMs: 15 * 60e3, limit: 25, standardHeaders: true, legacyHeaders: false });
// Second login limiter keyed by lowercased email: slows credential stuffing across rotating IPs.
const loginEmailLimit = rateLimit({
  windowMs: 15 * 60e3,
  limit: 5,
  skipSuccessfulRequests: true,
  skip: (req) => typeof req.body?.email !== 'string' || !req.body.email.trim(),
  keyGenerator: (req) => req.body.email.trim().toLowerCase(),
  message: { error: 'Too many login attempts. Try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
const COMMON_PASSWORDS = new Set(
  readFileSync(new URL('../common-passwords.txt', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);
const DUMMY = bcrypt.hashSync('timing-equalizer', 12);
const email = z.string().trim().toLowerCase().email('Enter a valid email').max(120);

const redirectFor = (u) => (u.role === 'admin' ? '/professor' : '/student');

r.post('/register', authLimit, async (req, res) => {
  const d = parse(
    z.object({
      name: z.string().trim().min(2, 'Name is too short').max(60),
      email,
      studentId: z.string().trim().regex(/^[A-Za-z0-9-]{3,20}$/, 'Student ID: 3-20 letters, numbers or dashes').optional().or(z.literal('')),
      password: z
        .string()
        .min(10, 'Use at least 10 characters')
        .max(72)
        .refine((v) => !COMMON_PASSWORDS.has(v.toLowerCase()), 'Choose a less common password'),
    }),
    req.body
  );
  const hash = await bcrypt.hash(d.password, 12);
  try {
    const { rows } = await q(
      `insert into users (name,email,student_id,password_hash) values ($1,$2,$3,$4) returning id,name,email,role,student_id`,
      [d.name, d.email, d.studentId ? d.studentId.toUpperCase() : null, hash]
    );
    res.status(201).json({ token: sign(rows[0]), user: rows[0], redirectTo: redirectFor(rows[0]) });
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'That email or student ID is already registered');
    throw e;
  }
});

r.post('/login', authLimit, loginEmailLimit, async (req, res) => {
  const d = parse(z.object({ email, password: z.string().min(1).max(72) }), req.body);
  const { rows } = await q('select id,name,email,role,student_id,password_hash from users where email=$1', [d.email]);
  // Always run bcrypt so response time doesn't reveal whether an account exists.
  const ok = await bcrypt.compare(d.password, rows[0]?.password_hash || DUMMY);
  if (!rows[0] || !ok) throw new HttpError(401, 'Email or password is incorrect');
  const { password_hash, ...user } = rows[0];
  res.json({ token: sign(user), user, redirectTo: redirectFor(user) });
});

r.get('/me', requireAuth, async (req, res) => {
  const { rows } = await q('select id,name,email,role,student_id from users where id=$1', [req.user.id]);
  if (!rows[0]) throw new HttpError(401, 'Account no longer exists');
  res.json({ user: rows[0], redirectTo: redirectFor(rows[0]) });
});

export default r;
