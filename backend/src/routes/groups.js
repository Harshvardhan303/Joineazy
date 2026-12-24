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
export async function myGroupInCourse(userId, courseId) {
  const { rows } = await q(
    `select g.id, g.course_id, g.name, coalesce(g.leader_id, g.created_by) as leader_id, lu.name as leader_name
       from groups g
       join group_members m on m.group_id=g.id
       left join users lu on lu.id=coalesce(g.leader_id, g.created_by)
      where m.user_id=$1 and g.course_id=$2`,
    [userId, courseId]
  );
  if (!rows[0]) return null;
  const g = rows[0];
  const mem = await q(
    `select u.id, u.name, u.student_id, (u.id = $2) as is_leader
       from group_members m join users u on u.id=m.user_id where m.group_id=$1 order by u.name`,
    [g.id, g.leader_id]
  );
  return { id: g.id, courseId: g.course_id, name: g.name, leaderId: g.leader_id, leaderName: g.leader_name, isLeader: g.leader_id === userId, members: mem.rows };
}

export async function myGroups(userId) {
  const { rows } = await q('select course_id from group_members where user_id=$1', [userId]);
  const groups = await Promise.all(rows.map((x) => myGroupInCourse(userId, x.course_id)));
  return groups.filter(Boolean);
}

r.get('/mine', async (req, res) => {
  if (req.query.courseId) {
    const cid = parse(id, req.query.courseId);
    return res.json({ group: await myGroupInCourse(req.user.id, cid) });
  }
  const groups = await myGroups(req.user.id);
  res.json({ group: groups[0] ?? null, groups });
});

r.post('/', async (req, res) => {
  const d = parse(
    z.object({
      courseId: id,
      name: z.string().trim().min(2, 'Group name is too short').max(40),
    }),
    req.body
  );
  const enrolled = await q('select 1 from course_enrollments where course_id=$1 and student_id=$2', [d.courseId, req.user.id]);
  if (!enrolled.rowCount) throw new HttpError(403, 'Enroll in this course before creating a group');

  const c = await pool.connect();
  try {
    await c.query('begin');
    const has = await c.query('select 1 from group_members where course_id=$1 and user_id=$2', [d.courseId, req.user.id]);
    if (has.rowCount) throw new HttpError(409, 'You are already in a group for this course');
    const g = await c.query(
      'insert into groups (course_id,name,leader_id,created_by) values ($1,$2,$3,$3) returning id',
      [d.courseId, d.name, req.user.id]
    );
    await c.query(
      'insert into group_members (group_id,course_id,user_id,added_by) values ($1,$2,$3,$3)',
      [g.rows[0].id, d.courseId, req.user.id]
    );
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    // two concurrent "create group" clicks: the unique(course_id, user_id) index is the real guard
    if (e.code === UNIQUE_VIOLATION) throw new HttpError(409, 'You are already in a group for this course');
    throw e;
  } finally { c.release(); }
  res.status(201).json({ group: await myGroupInCourse(req.user.id, d.courseId) });
});

const addLimit = rateLimit({ windowMs: 15 * 60e3, limit: 30, standardHeaders: true, legacyHeaders: false });
const NO_MATCH = 'No available enrolled student matches that email or ID';
r.post('/:id/members', addLimit, async (req, res) => {
  const gid = parse(id, req.params.id);
  const { identifier } = parse(z.object({ identifier: z.string().trim().min(3).max(120) }), req.body);
  const mine = await q('select course_id from group_members where group_id=$1 and user_id=$2', [gid, req.user.id]);
  if (!mine.rowCount) throw new HttpError(403, 'Only members can add people to this group');
  const cid = mine.rows[0].course_id;
  const { rows } = await q(
    `select u.id from users u
       join course_enrollments e on e.student_id=u.id and e.course_id=$2
      where u.role='student' and (u.email=lower($1) or u.student_id=upper($1))
        and not exists (select 1 from group_members m where m.course_id=$2 and m.user_id=u.id)`,
    [identifier, cid]
  );
  // Same answer whether the person doesn't exist, isn't enrolled, or is already grouped: no account enumeration.
  if (!rows[0]) throw new HttpError(404, NO_MATCH);
  try {
    await q('insert into group_members (group_id,course_id,user_id,added_by) values ($1,$2,$3,$4)', [gid, cid, rows[0].id, req.user.id]);
  } catch (e) {
    if (e.code === UNIQUE_VIOLATION) throw new HttpError(404, NO_MATCH); // someone grouped them a moment ago
    throw e;
  }
  res.status(201).json({ group: await myGroupInCourse(req.user.id, cid) });
});

// Remove a member (leader only) or leave the group (any member removing themselves).
// The leader can only leave once they are the last member and the group has no confirmations.
r.delete('/:id/members/:userId', async (req, res) => {
  const gid = parse(id, req.params.id);
  const uid = parse(id, req.params.userId).toLowerCase(); // pg returns lowercase uuids
  const g = await q(
    `select g.course_id, coalesce(g.leader_id, g.created_by) as leader_id
       from groups g join group_members m on m.group_id=g.id and m.user_id=$2 where g.id=$1`,
    [gid, req.user.id]
  );
  if (!g.rowCount) throw new HttpError(403, 'You are not in this group');
  const { course_id: cid, leader_id: leader } = g.rows[0];
  const self = uid === req.user.id;
  if (!self && leader !== req.user.id) throw new HttpError(403, 'Only the group leader can remove members');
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
  // A group whose leader account was deleted has no leader; tidy it up once the last member leaves.
  await q(`delete from groups g where g.id=$1 and not exists (select 1 from group_members where group_id=$1)
             and not exists (select 1 from submissions where group_id=$1)`, [gid]);
  res.json({ group: await myGroupInCourse(req.user.id, cid) });
});

export default r;
