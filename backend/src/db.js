import pg from 'pg';
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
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
create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);
-- one group per student keeps "who confirms for whom" unambiguous
create table if not exists group_members (
  group_id uuid not null references groups(id) on delete cascade,
  user_id uuid not null unique references users(id) on delete cascade,
  added_by uuid references users(id) on delete set null,
  primary key (group_id, user_id)
);
create table if not exists assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  due_date timestamptz not null,
  onedrive_link text not null,
  audience text not null check (audience in ('all','selected')) default 'all',
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists assignment_targets (
  assignment_id uuid not null references assignments(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  primary key (assignment_id, group_id)
);
create table if not exists submissions (
  assignment_id uuid not null references assignments(id) on delete cascade,
  group_id uuid not null references groups(id) on delete cascade,
  confirmed_by uuid not null references users(id) on delete set null,
  confirmed_at timestamptz not null default now(),
  primary key (assignment_id, group_id)
);
create index if not exists idx_targets_group on assignment_targets(group_id);
`;
export const migrate = () => q(SCHEMA);
