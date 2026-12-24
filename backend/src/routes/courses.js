import { Router } from 'express';
import { z } from 'zod';
import { q } from '../db.js';
import { HttpError, parse, requireAuth, requireRole } from '../middleware.js';
import { myGroupInCourse } from './groups.js';

const r = Router();
r.use(requireAuth);
const uuid = z.string().uuid();
const UNIQUE_VIOLATION = '23505';

const courseBody = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,20}$/, 'Course code: 2-20 letters, numbers or dashes'),
  title: z.string().trim().min(3, 'Course title is too short').max(120),
  description: z.string().trim().max(1000).default(''),
  term: z.string().trim().min(2, 'Term is too short').max(40).default('Fall 2026'),
  joinCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,20}$/, 'Join code: 3-20 letters, numbers or dashes').optional().or(z.literal('')),
});

// List courses: students see enrolled courses with progress; professors see courses with analytics.
r.get('/', async (req, res) => {
  if (req.user.role === 'admin') {
    const { rows } = await q(`
      select c.id, c.code, c.title, c.description, c.term, c.join_code, c.created_at,
        coalesce(u.name, 'Professor') as professor_name,
        (select count(*) from course_enrollments e where e.course_id=c.id)::int as student_count,
        (select count(*) from groups g where g.course_id=c.id)::int as group_count,
        (select count(*) from assignments a where a.course_id=c.id)::int as assignment_count,
        (
          coalesce((select count(*) from assignment_audience aa join assignments a on a.id=aa.assignment_id where a.course_id=c.id), 0) +
          coalesce((select count(*) from individual_audience ia join assignments a on a.id=ia.assignment_id where a.course_id=c.id), 0)
        )::int as expected_submissions,
        (
          coalesce((select count(*) from submissions s join assignment_audience aa using (assignment_id, group_id) join assignments a on a.id=s.assignment_id where a.course_id=c.id), 0) +
          coalesce((select count(*) from submissions s join individual_audience ia using (assignment_id, student_id) join assignments a on a.id=s.assignment_id where a.course_id=c.id), 0)
        )::int as confirmed_submissions
      from courses c
      left join users u on u.id=c.professor_id
      order by c.code`);
    return res.json({ courses: rows });
  }

  const { rows } = await q(`
    select c.id, c.code, c.title, c.description, c.term, c.join_code,
      coalesce(p.name, 'Professor') as professor_name,
      g.id as group_id, g.name as group_name, (g.leader_id = $1) as is_leader,
      (
        select count(*) from assignments a
        where a.course_id=c.id and (
          a.submission_type='individual'
          or a.audience='all'
          or (g.id is not null and exists (select 1 from assignment_targets t where t.assignment_id=a.id and t.group_id=g.id))
        )
      )::int as total_assignments,
      (
        select count(*) from assignments a
        where a.course_id=c.id and (
          (a.submission_type='individual' and exists (select 1 from submissions s where s.assignment_id=a.id and s.student_id=$1))
          or (a.submission_type='group' and g.id is not null and exists (select 1 from assignment_audience aa where aa.assignment_id=a.id and aa.group_id=g.id)
              and exists (select 1 from submissions s where s.assignment_id=a.id and s.group_id=g.id))
        )
      )::int as completed_assignments,
      (
        select count(*) from assignments a
        where a.course_id=c.id and a.due_date < now() and (
          (a.submission_type='individual' and not exists (select 1 from submissions s where s.assignment_id=a.id and s.student_id=$1))
          or (a.submission_type='group' and (a.audience='all' or (g.id is not null and exists (select 1 from assignment_targets t where t.assignment_id=a.id and t.group_id=g.id)))
              and not (g.id is not null and exists (select 1 from submissions s where s.assignment_id=a.id and s.group_id=g.id)))
        )
      )::int as overdue_assignments
    from course_enrollments e
    join courses c on c.id=e.course_id
    left join users p on p.id=c.professor_id
    left join group_members gm on gm.course_id=c.id and gm.user_id=$1
    left join groups g on g.id=gm.group_id
    where e.student_id=$1
    order by c.code`, [req.user.id]);
  res.json({ courses: rows });
});

// Available courses catalog for student self-enrollment (no peer PII exposed).
r.get('/catalog', requireRole('student'), async (req, res) => {
  const { rows } = await q(`
    select c.id, c.code, c.title, c.description, c.term, c.join_code,
      coalesce(p.name, 'Professor') as professor_name,
      exists (select 1 from course_enrollments e where e.course_id=c.id and e.student_id=$1) as enrolled
    from courses c
    left join users p on p.id=c.professor_id
    order by c.code`, [req.user.id]);
  res.json({ courses: rows });
});

r.post('/', requireRole('admin'), async (req, res) => {
  const d = parse(courseBody, req.body);
  const joinCode = d.joinCode || d.code.replace(/[^A-Z0-9]/g, '').slice(0, 12) || d.code;
  try {
    const { rows } = await q(
      `insert into courses (code,title,description,term,join_code,professor_id) values ($1,$2,$3,$4,$5,$6) returning *`,
      [d.code, d.title, d.description, d.term, joinCode, req.user.id]
    );
    res.status(201).json({ course: rows[0] });
  } catch (e) {
    if (e.code === UNIQUE_VIOLATION) throw new HttpError(409, 'That course code or join code already exists');
    throw e;
  }
});

r.put('/:id', requireRole('admin'), async (req, res) => {
  const cid = parse(uuid, req.params.id);
  const d = parse(courseBody, req.body);
  const joinCode = d.joinCode || d.code.replace(/[^A-Z0-9]/g, '').slice(0, 12) || d.code;
  try {
    const { rows } = await q(
      `update courses set code=$2,title=$3,description=$4,term=$5,join_code=$6 where id=$1 returning *`,
      [cid, d.code, d.title, d.description, d.term, joinCode]
    );
    if (!rows[0]) throw new HttpError(404, 'Course not found');
    res.json({ course: rows[0] });
  } catch (e) {
    if (e.code === UNIQUE_VIOLATION) throw new HttpError(409, 'That course code or join code already exists');
    throw e;
  }
});

r.delete('/:id', requireRole('admin'), async (req, res) => {
  const cid = parse(uuid, req.params.id);
  const del = await q('delete from courses where id=$1', [cid]);
  if (!del.rowCount) throw new HttpError(404, 'Course not found');
  res.status(204).end();
});

// Student joins a course using its join code.
r.post('/join', requireRole('student'), async (req, res) => {
  const { joinCode } = parse(z.object({ joinCode: z.string().trim().toUpperCase().min(2).max(20) }), req.body);
  const c = await q('select id, code, title, description, term, join_code from courses where join_code=$1 or code=$1', [joinCode]);
  if (!c.rows[0]) throw new HttpError(404, 'No course matches that join code');
  await q('insert into course_enrollments (course_id, student_id) values ($1,$2) on conflict do nothing', [c.rows[0].id, req.user.id]);
  res.status(201).json({ course: c.rows[0] });
});

// Professor enrolls a student by email or student ID.
r.post('/:id/enroll', requireRole('admin'), async (req, res) => {
  const cid = parse(uuid, req.params.id);
  const { identifier } = parse(z.object({ identifier: z.string().trim().min(3).max(120) }), req.body);
  const c = await q('select 1 from courses where id=$1', [cid]);
  if (!c.rowCount) throw new HttpError(404, 'Course not found');
  const u = await q(`select id, name, email, student_id from users where role='student' and (email=lower($1) or student_id=upper($1))`, [identifier]);
  if (!u.rows[0]) throw new HttpError(404, 'No student matches that email or student ID');
  const ins = await q('insert into course_enrollments (course_id, student_id) values ($1,$2) on conflict do nothing returning student_id', [cid, u.rows[0].id]);
  if (!ins.rowCount) throw new HttpError(409, 'Student is already enrolled in this course');
  res.status(201).json({ student: u.rows[0] });
});

// Professor unenrolls a student from a course and updates any course group membership cleanly.
r.delete('/:id/enroll/:studentId', requireRole('admin'), async (req, res) => {
  const cid = parse(uuid, req.params.id);
  const sid = parse(uuid, req.params.studentId);
  const del = await q('delete from course_enrollments where course_id=$1 and student_id=$2', [cid, sid]);
  if (!del.rowCount) throw new HttpError(404, 'Enrollment not found');
  const gm = await q('delete from group_members where course_id=$1 and user_id=$2 returning group_id', [cid, sid]);
  if (gm.rows[0]) {
    const gid = gm.rows[0].group_id;
    // If the unenrolled student was group leader, promote another remaining member (if any).
    await q(`update groups set leader_id = (select user_id from group_members where group_id=$1 limit 1)
              where id=$1 and leader_id=$2`, [gid, sid]);
    // Tidy up an empty group that has no confirmed submissions.
    await q(`delete from groups g where g.id=$1 and not exists (select 1 from group_members where group_id=$1)
               and not exists (select 1 from submissions where group_id=$1)`, [gid]);
  }
  res.status(204).end();
});

// Detailed course view (assignments, group, members/students) scoped to the caller's role.
r.get('/:id', async (req, res) => {
  const cid = parse(uuid, req.params.id);
  const cRes = await q(`
    select c.*, coalesce(p.name, 'Professor') as professor_name
    from courses c left join users p on p.id=c.professor_id where c.id=$1`, [cid]);
  if (!cRes.rows[0]) throw new HttpError(404, 'Course not found');
  const course = cRes.rows[0];

  if (req.user.role === 'admin') {
    const [students, groups, assignments] = await Promise.all([
      q(`select u.id, u.name, u.email, u.student_id, g.id as group_id, g.name as group_name, (g.leader_id = u.id) as is_leader
         from course_enrollments e
         join users u on u.id=e.student_id
         left join group_members gm on gm.course_id=$1 and gm.user_id=u.id
         left join groups g on g.id=gm.group_id
         where e.course_id=$1 order by u.name`, [cid]),
      q(`select g.id, g.name, g.leader_id, lu.name as leader_name,
          (select count(*) from group_members m where m.group_id=g.id)::int as members
         from groups g left join users lu on lu.id=g.leader_id
         where g.course_id=$1 order by g.name`, [cid]),
      q(`select a.*,
          case when a.submission_type='individual'
            then (select count(*) from individual_audience ia where ia.assignment_id=a.id)
            else (select count(*) from assignment_audience aa where aa.assignment_id=a.id)
          end::int as targeted,
          case when a.submission_type='individual'
            then (select count(*) from submissions s join individual_audience ia using (assignment_id, student_id) where s.assignment_id=a.id)
            else (select count(*) from submissions s join assignment_audience aa using (assignment_id, group_id) where s.assignment_id=a.id)
          end::int as confirmed,
          (select coalesce(json_agg(group_id),'[]') from assignment_targets t where t.assignment_id=a.id) as group_ids
         from assignments a where a.course_id=$1 order by a.due_date`, [cid]),
    ]);
    return res.json({ course, students: students.rows, groups: groups.rows, assignments: assignments.rows });
  }

  const enrolled = await q('select 1 from course_enrollments where course_id=$1 and student_id=$2', [cid, req.user.id]);
  if (!enrolled.rowCount) throw new HttpError(403, 'Enroll in this course to view its assignments');
  const group = await myGroupInCourse(req.user.id, cid);
  const gid = group?.id ?? null;
  const { rows: assignments } = await q(`
    select a.id, a.course_id, a.title, a.description, a.due_date, a.onedrive_link, a.submission_type, a.audience,
      coalesce(si.confirmed_at, sg.confirmed_at) as confirmed_at,
      coalesce(ui.name, ug.name) as confirmed_by,
      coalesce(si.status, sg.status) as submission_status
    from assignments a
    left join submissions si on a.submission_type='individual' and si.assignment_id=a.id and si.student_id=$2
    left join users ui on ui.id=si.confirmed_by
    left join submissions sg on a.submission_type='group' and $3::uuid is not null and sg.assignment_id=a.id and sg.group_id=$3
    left join users ug on ug.id=sg.confirmed_by
    where a.course_id=$1 and (
      a.submission_type='individual'
      or a.audience='all'
      or ($3::uuid is not null and exists (select 1 from assignment_targets t where t.assignment_id=a.id and t.group_id=$3))
    )
    order by a.due_date`, [cid, req.user.id, gid]);

  const enriched = assignments.map((a) => ({
    ...a,
    can_confirm: !a.confirmed_at && (a.submission_type === 'individual' || Boolean(group?.isLeader)),
  }));
  const done = enriched.filter((a) => a.confirmed_at).length;
  const overdue = enriched.filter((a) => !a.confirmed_at && new Date(a.due_date) < new Date()).length;
  res.json({ course, group, assignments: enriched, progress: { done, total: enriched.length, overdue } });
});

export default r;
