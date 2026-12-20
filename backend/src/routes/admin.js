import { Router } from 'express';
import { z } from 'zod';
import { q } from '../db.js';
import { HttpError, parse, requireAuth, requireRole } from '../middleware.js';

const r = Router();
r.use(requireAuth, requireRole('admin'));

// A confirmation only counts while its group is still in the assignment's audience.
const COUNTED = 'submissions s join assignment_audience aa using (assignment_id, group_id)';

r.get('/groups', async (_req, res) => {
  const { rows } = await q(`select g.id,g.name,(select count(*) from group_members m where m.group_id=g.id)::int members from groups g order by g.name`);
  res.json({ groups: rows });
});

r.get('/analytics', async (_req, res) => {
  const [totals, perAssignment, perGroup] = await Promise.all([
    q(`select (select count(*) from users where role='student')::int students,
              (select count(*) from users u where role='student' and not exists (select 1 from group_members m where m.user_id=u.id))::int ungrouped,
              (select count(*) from groups)::int groups,
              (select count(*) from assignments)::int assignments,
              (select count(*) from assignments where due_date < now())::int past_due`),
    q(`select a.id,a.title,a.due_date,
        (select count(*) from assignment_audience aa where aa.assignment_id=a.id)::int targeted,
        (select count(*) from ${COUNTED} where s.assignment_id=a.id)::int confirmed
       from assignments a order by a.due_date`),
    q(`select g.id,g.name,(select count(*) from group_members m where m.group_id=g.id)::int members,
        (select count(*) from assignment_audience aa where aa.group_id=g.id)::int due,
        (select count(*) from ${COUNTED} where s.group_id=g.id)::int done
       from groups g order by g.name`),
  ]);
  res.json({ totals: totals.rows[0], assignments: perAssignment.rows, groups: perGroup.rows });
});

// Student-wise view: every student, their group, and how many of their group's assignments are confirmed.
r.get('/students', async (_req, res) => {
  const { rows } = await q(`
    select u.id,u.name,u.email,u.student_id,g.id as group_id,g.name as group_name,
      coalesce((select count(*) from assignment_audience aa where aa.group_id=g.id),0)::int due,
      coalesce((select count(*) from ${COUNTED} where s.group_id=g.id),0)::int done,
      (select count(*) from submissions s where s.confirmed_by=u.id)::int confirmed_by_me
    from users u
    left join group_members m on m.user_id=u.id
    left join groups g on g.id=m.group_id
    where u.role='student'
    order by g.name nulls last, u.name`);
  res.json({ students: rows });
});

// Group-wise and student-wise view for one assignment.
r.get('/assignments/:id/status', async (req, res) => {
  const aid = parse(z.string().uuid(), req.params.id);
  const a = await q('select id from assignments where id=$1', [aid]);
  if (!a.rowCount) throw new HttpError(404, 'Assignment not found');
  const { rows } = await q(`
    select g.id,g.name,s.confirmed_at,cu.name as confirmed_by,
      coalesce((select json_agg(json_build_object('id',u.id,'name',u.name,'email',u.email,'studentId',u.student_id) order by u.name)
                from group_members m join users u on u.id=m.user_id where m.group_id=g.id),'[]') as members
    from assignment_audience aa
    join groups g on g.id=aa.group_id
    left join submissions s on s.assignment_id=aa.assignment_id and s.group_id=g.id
    left join users cu on cu.id=s.confirmed_by
    where aa.assignment_id=$1
    order by s.confirmed_at is null desc, g.name`, [aid]);
  res.json({ groups: rows });
});

export default r;
