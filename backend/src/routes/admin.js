import { Router } from 'express';
import { z } from 'zod';
import { q } from '../db.js';
import { HttpError, parse, requireAuth, requireRole } from '../middleware.js';

const r = Router();
r.use(requireAuth, requireRole('admin'));
const uuid = z.string().uuid();

const COUNTED_GRP = 'submissions s join assignment_audience aa using (assignment_id, group_id)';
const COUNTED_IND = 'submissions s join individual_audience ia using (assignment_id, student_id)';

r.get('/groups', async (req, res) => {
  const courseId = req.query.courseId ? parse(uuid, req.query.courseId) : null;
  const { rows } = await q(`
    select g.id, g.name, g.course_id, c.code as course_code, lu.name as leader_name,
      (select count(*) from group_members m where m.group_id=g.id)::int as members
    from groups g
    join courses c on c.id=g.course_id
    left join users lu on lu.id=coalesce(g.leader_id, g.created_by)
    where ($1::uuid is null or g.course_id=$1)
    order by c.code, g.name`, [courseId]);
  res.json({ groups: rows });
});

r.get('/analytics', async (req, res) => {
  const courseId = req.query.courseId ? parse(uuid, req.query.courseId) : null;
  const [totals, perCourse, perAssignment, perGroup] = await Promise.all([
    q(`select
        (select count(*) from courses where ($1::uuid is null or id=$1))::int as courses,
        (select count(*) from users where role='student' and ($1::uuid is null or exists (select 1 from course_enrollments e where e.course_id=$1 and e.student_id=users.id)))::int as students,
        (select count(*) from users u where role='student'
          and ($1::uuid is null or exists (select 1 from course_enrollments e where e.course_id=$1 and e.student_id=u.id))
          and not exists (select 1 from group_members m where m.user_id=u.id and ($1::uuid is null or m.course_id=$1)))::int as ungrouped,
        (select count(*) from groups where ($1::uuid is null or course_id=$1))::int as groups,
        (select count(*) from assignments where ($1::uuid is null or course_id=$1))::int as assignments,
        (select count(*) from assignments where due_date < now() and ($1::uuid is null or course_id=$1))::int as past_due`, [courseId]),
    q(`select c.id, c.code, c.title, c.term,
        (select count(*) from course_enrollments e where e.course_id=c.id)::int as students,
        (select count(*) from assignments a where a.course_id=c.id)::int as assignments,
        (
          coalesce((select count(*) from assignment_audience aa join assignments a on a.id=aa.assignment_id where a.course_id=c.id), 0) +
          coalesce((select count(*) from individual_audience ia join assignments a on a.id=ia.assignment_id where a.course_id=c.id), 0)
        )::int as targeted,
        (
          coalesce((select count(*) from ${COUNTED_GRP} join assignments a on a.id=s.assignment_id where a.course_id=c.id), 0) +
          coalesce((select count(*) from ${COUNTED_IND} join assignments a on a.id=s.assignment_id where a.course_id=c.id), 0)
        )::int as confirmed
       from courses c
       where ($1::uuid is null or c.id=$1)
       order by c.code`, [courseId]),
    q(`select a.id, a.course_id, c.code as course_code, a.title, a.due_date, a.submission_type,
        case when a.submission_type='individual'
          then (select count(*) from individual_audience ia where ia.assignment_id=a.id)
          else (select count(*) from assignment_audience aa where aa.assignment_id=a.id)
        end::int as targeted,
        case when a.submission_type='individual'
          then (select count(*) from ${COUNTED_IND} where s.assignment_id=a.id)
          else (select count(*) from ${COUNTED_GRP} where s.assignment_id=a.id)
        end::int as confirmed
       from assignments a
       join courses c on c.id=a.course_id
       where ($1::uuid is null or a.course_id=$1)
       order by a.due_date`, [courseId]),
    q(`select g.id, g.course_id, c.code as course_code, g.name, lu.name as leader_name,
        (select count(*) from group_members m where m.group_id=g.id)::int as members,
        (select count(*) from assignment_audience aa where aa.group_id=g.id)::int as due,
        (select count(*) from ${COUNTED_GRP} where s.group_id=g.id)::int as done
       from groups g
       join courses c on c.id=g.course_id
       left join users lu on lu.id=coalesce(g.leader_id, g.created_by)
       where ($1::uuid is null or g.course_id=$1)
       order by c.code, g.name`, [courseId]),
  ]);
  res.json({ totals: totals.rows[0], courses: perCourse.rows, assignments: perAssignment.rows, groups: perGroup.rows });
});

// Student-wise view: every student, their enrolled courses/groups, and combined individual + group completion.
r.get('/students', async (req, res) => {
  const courseId = req.query.courseId ? parse(uuid, req.query.courseId) : null;
  const { rows } = await q(`
    select u.id, u.name, u.email, u.student_id,
      (select count(*) from course_enrollments e where e.student_id=u.id and ($1::uuid is null or e.course_id=$1))::int as courses_count,
      (select string_agg(g.name, ', ' order by g.name) from group_members gm join groups g on g.id=gm.group_id where gm.user_id=u.id and ($1::uuid is null or gm.course_id=$1)) as group_name,
      (select g.id from group_members gm join groups g on g.id=gm.group_id where gm.user_id=u.id and ($1::uuid is null or gm.course_id=$1) order by g.name limit 1) as group_id,
      (
        coalesce((select count(*) from individual_audience ia join assignments a on a.id=ia.assignment_id where ia.student_id=u.id and ($1::uuid is null or a.course_id=$1)), 0) +
        coalesce((select count(*) from assignment_audience aa join group_members gm on gm.group_id=aa.group_id join assignments a on a.id=aa.assignment_id where gm.user_id=u.id and ($1::uuid is null or a.course_id=$1)), 0)
      )::int as due,
      (
        coalesce((select count(*) from ${COUNTED_IND} join assignments a on a.id=s.assignment_id where s.student_id=u.id and ($1::uuid is null or a.course_id=$1)), 0) +
        coalesce((select count(*) from ${COUNTED_GRP} join group_members gm on gm.group_id=s.group_id join assignments a on a.id=s.assignment_id where gm.user_id=u.id and ($1::uuid is null or a.course_id=$1)), 0)
      )::int as done,
      (select count(*) from submissions s join assignments a on a.id=s.assignment_id where s.confirmed_by=u.id and ($1::uuid is null or a.course_id=$1))::int as confirmed_by_me
    from users u
    where u.role='student'
      and ($1::uuid is null or exists (select 1 from course_enrollments e where e.course_id=$1 and e.student_id=u.id))
    order by u.name`, [courseId]);
  res.json({ students: rows });
});

const statusFilter = z.enum(['all', 'submitted', 'pending', 'overdue']).default('all');

// Status tracking for one assignment (supports both group and individual assignments + status filter).
r.get('/assignments/:id/status', async (req, res) => {
  const aid = parse(uuid, req.params.id);
  const filter = parse(statusFilter, req.query.status || 'all');
  const aRes = await q(
    `select a.id, a.course_id, c.code as course_code, a.title, a.due_date, a.submission_type
       from assignments a join courses c on c.id=a.course_id where a.id=$1`, [aid]
  );
  if (!aRes.rows[0]) throw new HttpError(404, 'Assignment not found');
  const assignment = aRes.rows[0];
  const pastDue = new Date(assignment.due_date) < new Date();
  const computeStatus = (confirmedAt) => (confirmedAt ? 'submitted' : pastDue ? 'overdue' : 'pending');

  if (assignment.submission_type === 'individual') {
    const { rows } = await q(`
      select u.id, u.name, u.email, u.student_id, s.confirmed_at, cu.name as confirmed_by
      from individual_audience ia
      join users u on u.id=ia.student_id
      left join submissions s on s.assignment_id=ia.assignment_id and s.student_id=u.id
      left join users cu on cu.id=s.confirmed_by
      where ia.assignment_id=$1
      order by s.confirmed_at is null desc, u.name`, [aid]);
    const allItems = rows.map((row) => ({ ...row, status: computeStatus(row.confirmed_at) }));
    const counts = {
      all: allItems.length,
      submitted: allItems.filter((x) => x.status === 'submitted').length,
      pending: allItems.filter((x) => x.status === 'pending').length,
      overdue: allItems.filter((x) => x.status === 'overdue').length,
    };
    const items = filter === 'all' ? allItems : allItems.filter((x) => x.status === filter);
    return res.json({ assignment, counts, items, groups: [] });
  }

  const { rows } = await q(`
    select g.id, g.name, lu.name as leader_name, s.confirmed_at, cu.name as confirmed_by,
      coalesce((select json_agg(json_build_object('id',u.id,'name',u.name,'email',u.email,'studentId',u.student_id,'isLeader',u.id=coalesce(g.leader_id,g.created_by)) order by u.name)
                from group_members m join users u on u.id=m.user_id where m.group_id=g.id),'[]') as members
    from assignment_audience aa
    join groups g on g.id=aa.group_id
    left join users lu on lu.id=coalesce(g.leader_id, g.created_by)
    left join submissions s on s.assignment_id=aa.assignment_id and s.group_id=g.id
    left join users cu on cu.id=s.confirmed_by
    where aa.assignment_id=$1
    order by s.confirmed_at is null desc, g.name`, [aid]);
  const allItems = rows.map((row) => ({ ...row, status: computeStatus(row.confirmed_at) }));
  const counts = {
    all: allItems.length,
    submitted: allItems.filter((x) => x.status === 'submitted').length,
    pending: allItems.filter((x) => x.status === 'pending').length,
    overdue: allItems.filter((x) => x.status === 'overdue').length,
  };
  const items = filter === 'all' ? allItems : allItems.filter((x) => x.status === filter);
  res.json({ assignment, counts, items, groups: items });
});

export default r;
