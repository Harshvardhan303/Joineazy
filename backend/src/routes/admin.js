import { Router } from 'express';
import { z } from 'zod';
import { q } from '../db.js';
import { parse, requireAuth, requireRole } from '../middleware.js';

const r = Router();
r.use(requireAuth, requireRole('admin'));

r.get('/groups', async (_req, res) => {
  const { rows } = await q(`select g.id,g.name,(select count(*) from group_members m where m.group_id=g.id)::int members from groups g order by g.name`);
  res.json({ groups: rows });
});

r.get('/analytics', async (_req, res) => {
  const [totals, perAssignment, perGroup] = await Promise.all([
    q(`select (select count(*) from users where role='student')::int students,(select count(*) from groups)::int groups,(select count(*) from assignments)::int assignments`),
    q(`select a.id,a.title,a.due_date,
        case when a.audience='all' then (select count(*) from groups) else (select count(*) from assignment_targets t where t.assignment_id=a.id) end::int targeted,
        (select count(*) from submissions s where s.assignment_id=a.id)::int confirmed
       from assignments a order by a.due_date`),
    q(`select g.id,g.name,(select count(*) from group_members m where m.group_id=g.id)::int members,
        (select count(*) from assignments a where a.audience='all' or exists (select 1 from assignment_targets t where t.assignment_id=a.id and t.group_id=g.id))::int due,
        (select count(*) from submissions s where s.group_id=g.id)::int done
       from groups g order by g.name`),
  ]);
  res.json({ totals: totals.rows[0], assignments: perAssignment.rows, groups: perGroup.rows });
});

// Group-wise and student-wise view for one assignment.
r.get('/assignments/:id/status', async (req, res) => {
  const aid = parse(z.string().uuid(), req.params.id);
  const { rows } = await q(`
    select g.id,g.name,s.confirmed_at,cu.name as confirmed_by,
      coalesce((select json_agg(json_build_object('name',u.name,'email',u.email,'studentId',u.student_id) order by u.name)
                from group_members m join users u on u.id=m.user_id where m.group_id=g.id),'[]') as members
    from groups g
    left join submissions s on s.assignment_id=$1 and s.group_id=g.id
    left join users cu on cu.id=s.confirmed_by
    where (select audience from assignments where id=$1)='all'
       or exists (select 1 from assignment_targets t where t.assignment_id=$1 and t.group_id=g.id)
    order by g.name`, [aid]);
  res.json({ groups: rows });
});

export default r;
