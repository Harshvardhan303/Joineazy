import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { pool, q } from '../db.js';
import { HttpError, parse, requireAuth, requireRole } from '../middleware.js';

const r = Router();
r.use(requireAuth, requireRole('student'));
const id = z.string().uuid();

// Peers see names and student IDs only. Emails stay private to each person and the professor.
export async function myGroup(userId) {
  const { rows } = await q(
    `select g.id, g.name, g.created_by from groups g join group_members m on m.group_id=g.id where m.user_id=$1`, [userId]);
  if (!rows[0]) return null;
  const g = rows[0];
  const mem = await q(
    `select u.id, u.name, u.student_id from group_members m join users u on u.id=m.user_id where m.group_id=$1 order by u.name`, [g.id]);
  return { id: g.id, name: g.name, isLeader: g.created_by === userId, members: mem.rows };
}

r.get('/mine', async (req, res) => res.json({ group: await myGroup(req.user.id) }));

r.post('/', async (req, res) => {
  const { name } = parse(z.object({ name: z.string().trim().min(2, 'Group name is too short').max(40) }), req.body);
  const c = await pool.connect();
  try {
    await c.query('begin');
    const has = await c.query('select 1 from group_members where user_id=$1', [req.user.id]);
    if (has.rowCount) throw new HttpError(409, 'You are already in a group');
    const g = await c.query('insert into groups (name,created_by) values ($1,$2) returning id', [name, req.user.id]);
    await c.query('insert into group_members (group_id,user_id,added_by) values ($1,$2,$2)', [g.rows[0].id, req.user.id]);
    await c.query('commit');
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  res.status(201).json({ group: await myGroup(req.user.id) });
});

const addLimit = rateLimit({ windowMs: 15 * 60e3, limit: 30, standardHeaders: true, legacyHeaders: false });
r.post('/:id/members', addLimit, async (req, res) => {
  const gid = parse(id, req.params.id);
  const { identifier } = parse(z.object({ identifier: z.string().trim().min(3).max(120) }), req.body);
  const mine = await q('select 1 from group_members where group_id=$1 and user_id=$2', [gid, req.user.id]);
  if (!mine.rowCount) throw new HttpError(403, 'Only members can add people to this group');
  const { rows } = await q(
    `select u.id from users u where u.role='student' and (u.email=lower($1) or u.student_id=upper($1))
       and not exists (select 1 from group_members m where m.user_id=u.id)`, [identifier]);
  // Same answer whether the person doesn't exist or is already grouped: no account enumeration.
  if (!rows[0]) throw new HttpError(404, 'No available student matches that email or ID');
  await q('insert into group_members (group_id,user_id,added_by) values ($1,$2,$3)', [gid, rows[0].id, req.user.id]);
  res.status(201).json({ group: await myGroup(req.user.id) });
});

export default r;
