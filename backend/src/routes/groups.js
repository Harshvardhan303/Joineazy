import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { pool, q } from '../db.js';
import { HttpError, parse, requireAuth, requireRole } from '../middleware.js';

const r = Router();
r.use(requireAuth, requireRole('student'));
const id = z.string().uuid();
const UNIQUE_VIOLATION = '23505';

// Peers see names and student IDs only. Emails stay private to each person and the professor.
export async function myGroup(userId) {
  const { rows } = await q(
    `select g.id, g.name, g.created_by from groups g join group_members m on m.group_id=g.id where m.user_id=$1`, [userId]);
  if (!rows[0]) return null;
  const g = rows[0];
  const mem = await q(
    `select u.id, u.name, u.student_id, (u.id = $2) as is_leader
       from group_members m join users u on u.id=m.user_id where m.group_id=$1 order by u.name`, [g.id, g.created_by]);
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
  } catch (e) {
    await c.query('rollback');
    // two concurrent "create group" clicks: the unique(user_id) constraint is the real guard
    if (e.code === UNIQUE_VIOLATION) throw new HttpError(409, 'You are already in a group');
    throw e;
  } finally { c.release(); }
  res.status(201).json({ group: await myGroup(req.user.id) });
});

const addLimit = rateLimit({ windowMs: 15 * 60e3, limit: 30, standardHeaders: true, legacyHeaders: false });
const NO_MATCH = 'No available student matches that email or ID';
r.post('/:id/members', addLimit, async (req, res) => {
  const gid = parse(id, req.params.id);
  const { identifier } = parse(z.object({ identifier: z.string().trim().min(3).max(120) }), req.body);
  const mine = await q('select 1 from group_members where group_id=$1 and user_id=$2', [gid, req.user.id]);
  if (!mine.rowCount) throw new HttpError(403, 'Only members can add people to this group');
  const { rows } = await q(
    `select u.id from users u where u.role='student' and (u.email=lower($1) or u.student_id=upper($1))
       and not exists (select 1 from group_members m where m.user_id=u.id)`, [identifier]);
  // Same answer whether the person doesn't exist or is already grouped: no account enumeration.
  if (!rows[0]) throw new HttpError(404, NO_MATCH);
  try {
    await q('insert into group_members (group_id,user_id,added_by) values ($1,$2,$3)', [gid, rows[0].id, req.user.id]);
  } catch (e) {
    if (e.code === UNIQUE_VIOLATION) throw new HttpError(404, NO_MATCH); // someone grouped them a moment ago
    throw e;
  }
  res.status(201).json({ group: await myGroup(req.user.id) });
});

// Remove a member (leader only) or leave the group (any member removing themselves).
// The leader can only leave once they are the last member, which deletes the group.
r.delete('/:id/members/:userId', async (req, res) => {
  const gid = parse(id, req.params.id);
  const uid = parse(id, req.params.userId).toLowerCase(); // pg returns lowercase uuids
  const g = await q(
    `select g.created_by from groups g join group_members m on m.group_id=g.id and m.user_id=$2 where g.id=$1`, [gid, req.user.id]);
  if (!g.rowCount) throw new HttpError(403, 'You are not in this group');
  const leader = g.rows[0].created_by;
  const self = uid === req.user.id;
  if (!self && leader !== req.user.id) throw new HttpError(403, 'Only the group creator can remove members');
  if (uid === leader) {
    const n = await q('select count(*)::int n from group_members where group_id=$1', [gid]);
    if (n.rows[0].n > 1) throw new HttpError(409, 'Remove the other members before leaving your own group');
    const done = await q('select 1 from submissions where group_id=$1 limit 1', [gid]);
    if (done.rowCount) throw new HttpError(409, 'This group has confirmed submissions, so it cannot be deleted');
    await q('delete from groups where id=$1', [gid]);
    return res.json({ group: null });
  }
  const del = await q('delete from group_members where group_id=$1 and user_id=$2', [gid, uid]);
  if (!del.rowCount) throw new HttpError(404, 'That person is not in this group');
  // A group whose creator account was deleted has no leader; tidy it up once the last member leaves.
  await q(`delete from groups g where g.id=$1 and not exists (select 1 from group_members where group_id=$1)
             and not exists (select 1 from submissions where group_id=$1)`, [gid]);
  res.json({ group: await myGroup(req.user.id) });
});

export default r;
