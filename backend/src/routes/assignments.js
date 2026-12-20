import { Router } from 'express';
import { z } from 'zod';
import { pool, q } from '../db.js';
import { HttpError, parse, requireAuth, requireRole, signConfirm, verifyConfirm } from '../middleware.js';

const r = Router();
r.use(requireAuth);
const id = z.string().uuid();
const HOSTS = ['onedrive.live.com', '1drv.ms', 'onedrive.com', 'sharepoint.com'];
const link = z.string().trim().max(500).url('Enter a valid link').refine((v) => {
  try { const u = new URL(v); return u.protocol === 'https:' && HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h)); }
  catch { return false; }
}, 'Use an https OneDrive or SharePoint link');

const body = z.object({
  title: z.string().trim().min(3, 'Title is too short').max(120),
  description: z.string().trim().max(2000).default(''),
  dueDate: z.string().datetime({ message: 'Pick a valid due date' }),
  onedriveLink: link,
  audience: z.enum(['all', 'selected']),
  groupIds: z.array(z.string().uuid()).max(500).default([]).transform((ids) => [...new Set(ids.map((x) => x.toLowerCase()))]),
}).refine((d) => d.audience === 'all' || d.groupIds.length > 0, { message: 'Select at least one group', path: ['groupIds'] });

r.get('/', async (req, res) => {
  if (req.user.role === 'admin') {
    const { rows } = await q(`
      select a.*,
        (select count(*) from assignment_audience aa where aa.assignment_id=a.id)::int as targeted,
        (select count(*) from submissions s join assignment_audience aa using (assignment_id, group_id) where s.assignment_id=a.id)::int as confirmed,
        (select coalesce(json_agg(group_id),'[]') from assignment_targets t where t.assignment_id=a.id) as group_ids
      from assignments a order by a.due_date`);
    return res.json({ assignments: rows });
  }
  const m = await q('select group_id from group_members where user_id=$1', [req.user.id]);
  const gid = m.rows[0]?.group_id ?? null;
  const { rows } = await q(`
    select a.id,a.title,a.description,a.due_date,a.onedrive_link,s.confirmed_at,u.name as confirmed_by
    from assignments a
    left join submissions s on s.assignment_id=a.id and s.group_id=$1
    left join users u on u.id=s.confirmed_by
    where a.audience='all' or exists (select 1 from assignment_audience aa where aa.assignment_id=a.id and aa.group_id=$1)
    order by a.due_date`, [gid]);
  res.json({ assignments: rows });
});

async function save(c, aid, d, userId) {
  if (d.audience === 'selected') {
    const ok = await c.query('select count(*)::int n from groups where id = any($1::uuid[])', [d.groupIds]);
    if (ok.rows[0].n !== d.groupIds.length) throw new HttpError(400, 'One of the selected groups does not exist');
  }
  if (!aid) {
    const a = await c.query(
      'insert into assignments (title,description,due_date,onedrive_link,audience,created_by) values ($1,$2,$3,$4,$5,$6) returning id',
      [d.title, d.description, d.dueDate, d.onedriveLink, d.audience, userId]);
    aid = a.rows[0].id;
  } else {
    const u = await c.query(
      'update assignments set title=$2,description=$3,due_date=$4,onedrive_link=$5,audience=$6 where id=$1',
      [aid, d.title, d.description, d.dueDate, d.onedriveLink, d.audience]);
    if (!u.rowCount) throw new HttpError(404, 'Assignment not found');
    await c.query('delete from assignment_targets where assignment_id=$1', [aid]);
  }
  if (d.audience === 'selected')
    await c.query('insert into assignment_targets (assignment_id,group_id) select $1, unnest($2::uuid[])', [aid, d.groupIds]);
  return aid;
}
const tx = async (fn) => {
  const c = await pool.connect();
  try { await c.query('begin'); const out = await fn(c); await c.query('commit'); return out; }
  catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
};

r.post('/', requireRole('admin'), async (req, res) => {
  const d = parse(body, req.body);
  res.status(201).json({ id: await tx((c) => save(c, null, d, req.user.id)) });
});
r.put('/:id', requireRole('admin'), async (req, res) => {
  const d = parse(body, req.body);
  res.json({ id: await tx((c) => save(c, parse(id, req.params.id), d, req.user.id)) });
});
r.delete('/:id', requireRole('admin'), async (req, res) => {
  const del = await q('delete from assignments where id=$1', [parse(id, req.params.id)]);
  if (!del.rowCount) throw new HttpError(404, 'Assignment not found');
  res.status(204).end();
});

// Two-step confirmation. Step 1 ("Yes, I have submitted") returns a 2-minute token bound to
// this user, group and assignment. Step 2 must present it, so a stray request can't confirm.
async function context(req) {
  const aid = parse(id, req.params.id);
  if (req.user.role !== 'student') throw new HttpError(403, 'Only students confirm submissions');
  const m = await q('select group_id from group_members where user_id=$1', [req.user.id]);
  if (!m.rows[0]) throw new HttpError(400, 'Join or create a group first');
  const gid = m.rows[0].group_id;
  const ok = await q('select 1 from assignment_audience where assignment_id=$1 and group_id=$2', [aid, gid]);
  if (!ok.rowCount) throw new HttpError(404, 'Assignment not found');
  return { aid, gid };
}
r.post('/:id/confirm/start', async (req, res) => {
  const { aid, gid } = await context(req);
  const done = await q('select 1 from submissions where assignment_id=$1 and group_id=$2', [aid, gid]);
  if (done.rowCount) throw new HttpError(409, 'Your group has already confirmed this');
  res.json({ token: signConfirm({ u: req.user.id, a: aid, g: gid }) });
});
r.post('/:id/confirm', async (req, res) => {
  const { aid, gid } = await context(req);
  const { token } = parse(z.object({ token: z.string().max(1000) }), req.body);
  let p;
  try { p = verifyConfirm(token); } catch { throw new HttpError(400, 'Confirmation expired. Start again.'); }
  if (p.purpose !== 'confirm' || p.u !== req.user.id || p.a !== aid || p.g !== gid) throw new HttpError(400, 'Confirmation does not match');
  const ins = await q('insert into submissions (assignment_id,group_id,confirmed_by) values ($1,$2,$3) on conflict do nothing returning confirmed_at', [aid, gid, req.user.id]);
  if (!ins.rowCount) throw new HttpError(409, 'Your group has already confirmed this');
  res.status(201).json({ confirmedAt: ins.rows[0].confirmed_at });
});

export default r;
