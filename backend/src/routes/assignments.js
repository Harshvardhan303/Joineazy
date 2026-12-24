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
  courseId: id,
  title: z.string().trim().min(3, 'Title is too short').max(120),
  description: z.string().trim().max(2000).default(''),
  dueDate: z.string().datetime({ message: 'Pick a valid due date' }),
  onedriveLink: link,
  submissionType: z.enum(['individual', 'group']).default('group'),
  audience: z.enum(['all', 'selected']).default('all'),
  groupIds: z.array(z.string().uuid()).max(500).default([]).transform((ids) => [...new Set(ids.map((x) => x.toLowerCase()))]),
}).refine((d) => d.submissionType === 'individual' || d.audience === 'all' || d.groupIds.length > 0, {
  message: 'Select at least one group',
  path: ['groupIds'],
});

r.get('/', async (req, res) => {
  const courseId = req.query.courseId ? parse(id, req.query.courseId) : null;
  if (req.user.role === 'admin') {
    const { rows } = await q(`
      select a.*, c.code as course_code, c.title as course_title,
        case when a.submission_type='individual'
          then (select count(*) from individual_audience ia where ia.assignment_id=a.id)
          else (select count(*) from assignment_audience aa where aa.assignment_id=a.id)
        end::int as targeted,
        case when a.submission_type='individual'
          then (select count(*) from submissions s join individual_audience ia using (assignment_id, student_id) where s.assignment_id=a.id)
          else (select count(*) from submissions s join assignment_audience aa using (assignment_id, group_id) where s.assignment_id=a.id)
        end::int as confirmed,
        (select coalesce(json_agg(group_id),'[]') from assignment_targets t where t.assignment_id=a.id) as group_ids
      from assignments a
      join courses c on c.id=a.course_id
      where ($1::uuid is null or a.course_id=$1)
      order by a.due_date`, [courseId]);
    return res.json({ assignments: rows });
  }

  const { rows } = await q(`
    select a.id, a.course_id, c.code as course_code, c.title as course_title,
      a.title, a.description, a.due_date, a.onedrive_link, a.submission_type,
      coalesce(si.confirmed_at, sg.confirmed_at) as confirmed_at,
      coalesce(ui.name, ug.name) as confirmed_by,
      g.id as group_id, g.name as group_name,
      (coalesce(g.leader_id, g.created_by) = $1) as is_leader,
      lu.name as leader_name
    from course_enrollments e
    join courses c on c.id=e.course_id
    join assignments a on a.course_id=c.id
    left join group_members gm on gm.course_id=c.id and gm.user_id=$1
    left join groups g on g.id=gm.group_id
    left join users lu on lu.id=coalesce(g.leader_id, g.created_by)
    left join submissions si on a.submission_type='individual' and si.assignment_id=a.id and si.student_id=$1
    left join users ui on ui.id=si.confirmed_by
    left join submissions sg on a.submission_type='group' and g.id is not null and sg.assignment_id=a.id and sg.group_id=g.id
    left join users ug on ug.id=sg.confirmed_by
    where e.student_id=$1
      and ($2::uuid is null or a.course_id=$2)
      and (
        a.submission_type='individual'
        or a.audience='all'
        or (g.id is not null and exists (select 1 from assignment_targets t where t.assignment_id=a.id and t.group_id=g.id))
      )
    order by a.due_date`, [req.user.id, courseId]);

  const assignments = rows.map((a) => ({
    ...a,
    can_confirm: !a.confirmed_at && (a.submission_type === 'individual' || Boolean(a.is_leader)),
  }));
  res.json({ assignments });
});

async function save(c, aid, d, userId) {
  const course = await c.query('select 1 from courses where id=$1', [d.courseId]);
  if (!course.rowCount) throw new HttpError(404, 'Course not found');
  const audience = d.submissionType === 'individual' ? 'all' : d.audience;
  const groupIds = d.submissionType === 'group' && audience === 'selected' ? d.groupIds : [];
  if (groupIds.length) {
    const ok = await c.query('select count(*)::int n from groups where course_id=$1 and id = any($2::uuid[])', [d.courseId, groupIds]);
    if (ok.rows[0].n !== groupIds.length) throw new HttpError(400, 'One of the selected groups does not exist in this course');
  }
  if (!aid) {
    const a = await c.query(
      'insert into assignments (course_id,title,description,due_date,onedrive_link,submission_type,audience,created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id',
      [d.courseId, d.title, d.description, d.dueDate, d.onedriveLink, d.submissionType, audience, userId]
    );
    aid = a.rows[0].id;
  } else {
    const u = await c.query(
      'update assignments set course_id=$2,title=$3,description=$4,due_date=$5,onedrive_link=$6,submission_type=$7,audience=$8 where id=$1',
      [aid, d.courseId, d.title, d.description, d.dueDate, d.onedriveLink, d.submissionType, audience]
    );
    if (!u.rowCount) throw new HttpError(404, 'Assignment not found');
    await c.query('delete from assignment_targets where assignment_id=$1', [aid]);
  }
  if (groupIds.length) {
    await c.query('insert into assignment_targets (assignment_id,group_id) select $1, unnest($2::uuid[])', [aid, groupIds]);
  }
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

// Two-step confirmation, enforced on the server for both individual and group assignments.
// Group assignments additionally enforce that ONLY the group leader can acknowledge submission.
async function context(req) {
  const aid = parse(id, req.params.id);
  if (req.user.role !== 'student') throw new HttpError(403, 'Only students confirm submissions');
  const aRes = await q('select id, course_id, submission_type from assignments where id=$1', [aid]);
  if (!aRes.rows[0]) throw new HttpError(404, 'Assignment not found');
  const { course_id: cid, submission_type: type } = aRes.rows[0];

  const enrolled = await q('select 1 from course_enrollments where course_id=$1 and student_id=$2', [cid, req.user.id]);
  if (!enrolled.rowCount) throw new HttpError(404, 'Assignment not found');

  if (type === 'individual') {
    return { aid, cid, type, gid: null };
  }

  const m = await q(
    `select g.id, coalesce(g.leader_id, g.created_by) as leader_id
       from group_members gm join groups g on g.id=gm.group_id
      where gm.user_id=$1 and gm.course_id=$2`,
    [req.user.id, cid]
  );
  if (!m.rows[0]) throw new HttpError(400, 'Join or create a group in this course first');
  const { id: gid, leader_id: leaderId } = m.rows[0];
  const ok = await q('select 1 from assignment_audience where assignment_id=$1 and group_id=$2', [aid, gid]);
  if (!ok.rowCount) throw new HttpError(404, 'Assignment not found');
  if (leaderId !== req.user.id) throw new HttpError(403, 'Only the group leader can acknowledge group submissions');
  return { aid, cid, type, gid };
}

r.post('/:id/confirm/start', async (req, res) => {
  const { aid, type, gid } = await context(req);
  if (type === 'individual') {
    const done = await q('select 1 from submissions where assignment_id=$1 and student_id=$2', [aid, req.user.id]);
    if (done.rowCount) throw new HttpError(409, 'You have already confirmed this assignment');
    return res.json({ token: signConfirm({ u: req.user.id, a: aid, t: 'individual' }) });
  }
  const done = await q('select 1 from submissions where assignment_id=$1 and group_id=$2', [aid, gid]);
  if (done.rowCount) throw new HttpError(409, 'Your group has already confirmed this');
  res.json({ token: signConfirm({ u: req.user.id, a: aid, g: gid, t: 'group' }) });
});

r.post('/:id/confirm', async (req, res) => {
  const { aid, type, gid } = await context(req);
  const { token } = parse(z.object({ token: z.string().max(1000) }), req.body);
  let p;
  try { p = verifyConfirm(token); } catch { throw new HttpError(400, 'Confirmation expired. Start again.'); }
  if (p.purpose !== 'confirm' || p.u !== req.user.id || p.a !== aid || p.t !== type) {
    throw new HttpError(400, 'Confirmation does not match');
  }
  if (type === 'individual') {
    const ins = await q(
      `insert into submissions (assignment_id,student_id,confirmed_by,status) values ($1,$2,$2,'acknowledged')
       on conflict (assignment_id, student_id) where student_id is not null do nothing returning confirmed_at`,
      [aid, req.user.id]
    );
    if (!ins.rowCount) throw new HttpError(409, 'You have already confirmed this assignment');
    return res.status(201).json({ confirmedAt: ins.rows[0].confirmed_at, status: 'acknowledged' });
  }
  if (p.g !== gid) throw new HttpError(400, 'Confirmation does not match');
  const ins = await q(
    `insert into submissions (assignment_id,group_id,confirmed_by,status) values ($1,$2,$3,'acknowledged')
     on conflict (assignment_id, group_id) where group_id is not null do nothing returning confirmed_at`,
    [aid, gid, req.user.id]
  );
  if (!ins.rowCount) throw new HttpError(409, 'Your group has already confirmed this');
  res.status(201).json({ confirmedAt: ins.rows[0].confirmed_at, status: 'acknowledged' });
});

export default r;
