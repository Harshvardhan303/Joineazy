import pg from 'pg';
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  max: Number(process.env.DB_POOL_MAX) || 10, // keep small on free-tier hosted Postgres
});
export const q = (text, params) => pool.query(text, params);

const SCHEMA = `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  student_id text unique,
  password_hash text not null,
  role text not null check (role in ('student','admin')) default 'student',
  created_at timestamptz not null default now()
);

create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text not null default '',
  term text not null default 'Fall 2026',
  join_code text not null unique,
  professor_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists course_enrollments (
  course_id uuid not null references courses(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  primary key (course_id, student_id)
);

create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references courses(id) on delete cascade,
  name text not null,
  leader_id uuid references users(id) on delete set null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists group_members (
  group_id uuid not null references groups(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  added_by uuid references users(id) on delete set null,
  primary key (group_id, user_id)
);

create table if not exists assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references courses(id) on delete cascade,
  title text not null,
  description text not null default '',
  due_date timestamptz not null,
  onedrive_link text not null,
  submission_type text not null default 'group' constraint assignments_submission_type_check check (submission_type in ('individual','group')),
  audience text not null check (audience in ('all','selected')) default 'all',
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists assignment_targets (
  assignment_id uuid not null references assignments(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  primary key (assignment_id, group_id)
);

create table if not exists submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  group_id uuid references groups(id) on delete cascade,
  student_id uuid references users(id) on delete cascade,
  confirmed_by uuid references users(id) on delete set null,
  status text not null check (status in ('submitted','acknowledged')) default 'acknowledged',
  confirmed_at timestamptz not null default now(),
  constraint submissions_owner_xor check ((group_id is not null and student_id is null) or (group_id is null and student_id is not null))
);

-- Safe, idempotent upgrade from Task 1 databases (e.g. existing live Neon rows):
-- adds new columns, relaxes old single-group/group-only constraints, and backfills a default course.
do $$
declare
  default_course uuid;
  first_admin uuid;
begin
  alter table groups add column if not exists course_id uuid references courses(id) on delete cascade;
  alter table groups add column if not exists leader_id uuid references users(id) on delete set null;
  update groups set leader_id = created_by where leader_id is null and created_by is not null;

  alter table group_members add column if not exists course_id uuid references courses(id) on delete cascade;
  if exists (select 1 from pg_constraint where conname = 'group_members_user_id_key') then
    alter table group_members drop constraint group_members_user_id_key;
  end if;

  alter table assignments add column if not exists course_id uuid references courses(id) on delete cascade;
  alter table assignments add column if not exists submission_type text not null default 'group';
  if not exists (select 1 from pg_constraint where conname = 'assignments_submission_type_check') then
    alter table assignments add constraint assignments_submission_type_check check (submission_type in ('individual','group'));
  end if;

  alter table submissions add column if not exists id uuid default gen_random_uuid();
  update submissions set id = gen_random_uuid() where id is null;
  alter table submissions alter column id set not null;
  alter table submissions add column if not exists student_id uuid references users(id) on delete cascade;
  alter table submissions add column if not exists status text not null default 'acknowledged';
  if exists (
    select 1 from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'submissions'::regclass and c.contype = 'p' and a.attname = 'group_id'
  ) then
    alter table submissions drop constraint submissions_pkey;
    alter table submissions add primary key (id);
  end if;
  alter table submissions alter column group_id drop not null;
  if not exists (select 1 from pg_constraint where conname = 'submissions_owner_xor') then
    alter table submissions add constraint submissions_owner_xor
      check ((group_id is not null and student_id is null) or (group_id is null and student_id is not null));
  end if;

  if exists (select 1 from assignments where course_id is null)
     or exists (select 1 from groups where course_id is null) then
    select id into default_course from courses where code = 'CS-101' limit 1;
    if default_course is null then
      select id into first_admin from users where role = 'admin' order by created_at limit 1;
      insert into courses (code, title, description, term, join_code, professor_id)
      values ('CS-101', 'Software Engineering Studio', 'Core full-stack project studio and group coursework.', 'Fall 2026', 'CS101', first_admin)
      returning id into default_course;
    end if;
    update groups set course_id = default_course where course_id is null;
    update assignments set course_id = default_course where course_id is null;
    update group_members m set course_id = g.course_id from groups g where g.id = m.group_id and m.course_id is null;
    insert into course_enrollments (course_id, student_id)
      select default_course, u.id from users u where u.role = 'student'
      on conflict do nothing;
  end if;
end $$;

create unique index if not exists uq_group_members_course_user on group_members(course_id, user_id);
create unique index if not exists uq_submissions_group on submissions(assignment_id, group_id) where group_id is not null;
create unique index if not exists uq_submissions_student on submissions(assignment_id, student_id) where student_id is not null;
create index if not exists idx_enrollments_student on course_enrollments(student_id);
create index if not exists idx_assignments_course on assignments(course_id);
create index if not exists idx_groups_course on groups(course_id);
create index if not exists idx_targets_group on assignment_targets(group_id);
create index if not exists idx_submissions_group on submissions(group_id);
create index if not exists idx_submissions_student on submissions(student_id);

-- Single source of truth for group assignment targeting (scoped to the assignment's course).
create or replace view assignment_audience as
  select a.id as assignment_id, g.id as group_id
    from assignments a
    join groups g on g.course_id = a.course_id
   where a.submission_type = 'group' and a.audience = 'all'
  union all
  select t.assignment_id, t.group_id
    from assignment_targets t
    join assignments a on a.id = t.assignment_id
    join groups g on g.id = t.group_id and g.course_id = a.course_id
   where a.submission_type = 'group' and a.audience = 'selected';

-- Single source of truth for individual assignment targeting (all students enrolled in that course).
create or replace view individual_audience as
  select a.id as assignment_id, e.student_id
    from assignments a
    join course_enrollments e on e.course_id = a.course_id
   where a.submission_type = 'individual';
`;

export const migrate = () => q(SCHEMA);
