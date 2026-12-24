// End-to-end API test: uses TEST_DATABASE_URL (real Postgres in CI) when set, or boots an
// in-memory Postgres (PGlite over the wire protocol) locally. No Docker needed: `npm test`.
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORT = 4100, PG = 5433, BASE = `http://127.0.0.1:${PORT}/api`;
const extUrl = process.env.TEST_DATABASE_URL;
let db, server, dbUrl;
if (extUrl) {
  dbUrl = extUrl;
  db = new pg.Pool({ connectionString: extUrl });
} else {
  db = await PGlite.create();
  server = new PGLiteSocketServer({ db, port: PG, host: '127.0.0.1' });
  await server.start();
  dbUrl = `postgres://postgres:postgres@127.0.0.1:${PG}/postgres`;
}

const api = spawn(process.execPath, ['src/index.js'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  env: { ...process.env, PORT: String(PORT), DATABASE_URL: dbUrl,
    DB_POOL_MAX: extUrl ? '10' : '1', JWT_SECRET: 'x'.repeat(48), ADMIN_EMAIL: 'Prof@Example.edu', ADMIN_PASSWORD: 'ProfPassword123', CORS_ORIGIN: 'http://localhost:5173' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
api.stdout.on('data', (d) => (logs += d)); api.stderr.on('data', (d) => (logs += d));
for (let i = 0; i < 100 && !logs.includes('ready'); i++) await new Promise((r) => setTimeout(r, 200));
if (!logs.includes('ready')) { console.error('API did not start\n' + logs); process.exit(1); }

let pass = 0, fail = 0;
const ok = (cond, name, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
async function call(method, path, body, token, headers = {}) {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers }, body: body && JSON.stringify(body) });
  const d = r.status === 204 ? {} : await r.json().catch(() => ({}));
  return { s: r.status, d };
}

try {
  ok((await call('GET', '/health')).s === 200, 'health');
  const reg = (name, email, studentId) => call('POST', '/auth/register', { name, email, studentId, password: 'StudentPass123' });
  const A = await reg('Asha', 'asha@uni.edu', 's-001'), B = await reg('Bilal', 'bilal@uni.edu', 'S-002'), C = await reg('Chen', 'chen@uni.edu', '');
  ok(A.s === 201 && B.s === 201 && C.s === 201, 'register three students');
  ok(A.d.redirectTo === '/student', 'student auth returns /student redirect');
  ok((await reg('Dup', 'ASHA@uni.edu', '')).s === 409, 'duplicate email rejected (case-insensitive)');
  ok((await call('POST', '/auth/register', { name: 'x', email: 'bad', password: 'short' })).s === 400, 'invalid register body -> 400');
  const common1 = await call('POST', '/auth/register', { name: 'Weak User', email: 'weak1@uni.edu', password: 'Password123' });
  const common2 = await call('POST', '/auth/register', { name: 'Weak User', email: 'weak2@uni.edu', password: '1234567890' });
  ok(common1.s === 400 && common2.s === 400, 'common passwords rejected on register (case-insensitive)', JSON.stringify([common1, common2]));
  const ta = A.d.token, tb = B.d.token, tc = C.d.token;

  ok((await call('POST', '/auth/login', { email: 'prof@example.edu', password: 'nope' })).s === 401, 'wrong admin password -> 401');
  const P = await call('POST', '/auth/login', { email: 'prof@example.edu', password: 'ProfPassword123' });
  ok(P.s === 200 && P.d.user.role === 'admin' && P.d.redirectTo === '/professor', 'admin login + /professor redirect');
  const tp = P.d.token;
  ok((await call('GET', '/admin/analytics', null, ta)).s === 403, 'student blocked from admin route');
  ok((await call('GET', '/admin/analytics')).s === 401, 'no token -> 401');
  ok((await call('POST', '/groups', { courseId: '00000000-0000-4000-8000-000000000000', name: 'Prof group' }, tp)).s === 403, 'admin blocked from student route');

  // Courses & Enrollments
  const C1 = await call('POST', '/courses', { code: 'CS-101', title: 'Software Engineering', description: 'Group & solo builds', term: 'Fall 2026', joinCode: 'SE101' }, tp);
  const C2 = await call('POST', '/courses', { code: 'CS-202', title: 'Database Systems', term: 'Fall 2026', joinCode: 'DB202' }, tp);
  ok(C1.s === 201 && C2.s === 201, 'admin creates two courses');
  ok((await call('POST', '/courses', { code: 'cs-101', title: 'Dup' }, tp)).s === 409, 'duplicate course code rejected -> 409');
  ok((await call('POST', '/courses', { code: 'CS-303', title: 'Student attempt' }, ta)).s === 403, 'student cannot create course');
  const c1 = C1.d.course.id, c2 = C2.d.course.id;

  ok((await call('GET', `/courses/${c1}`, null, ta)).s === 403, 'unenrolled student cannot open course page');
  ok((await call('POST', '/courses/join', { joinCode: 'se101' }, ta)).s === 201, 'student A joins CS-101 by join code');
  ok((await call('POST', '/courses/join', { joinCode: 'NOPE' }, ta)).s === 404, 'invalid join code -> 404');
  ok((await call('POST', `/courses/${c1}/enroll`, { identifier: 's-002' }, tp)).s === 201, 'admin enrolls student B by student ID');
  ok((await call('POST', `/courses/${c1}/enroll`, { identifier: 'chen@uni.edu' }, tp)).s === 201, 'admin enrolls student C by email');
  ok((await call('POST', '/courses/join', { joinCode: 'DB202' }, ta)).s === 201, 'student A also joins CS-202');

  const coursesA = await call('GET', '/courses', null, ta);
  ok(coursesA.s === 200 && coursesA.d.courses.length === 2, 'student A sees 2 enrolled courses');

  // Course-scoped groups
  const G1 = await call('POST', '/groups', { courseId: c1, name: 'Team Alpha' }, ta);
  ok(G1.s === 201 && G1.d.group.isLeader, 'student creates group in CS-101 and becomes leader');
  ok((await call('POST', '/groups', { courseId: c1, name: 'Again' }, ta)).s === 409, 'second group in same course -> 409');
  ok((await call('POST', '/groups', { courseId: c2, name: 'DB Squad' }, ta)).s === 201, 'student can create another group in a different course');
  const g1 = G1.d.group.id;

  const addB = await call('POST', `/groups/${g1}/members`, { identifier: 's-002' }, ta);
  ok(addB.s === 201 && addB.d.group.members.length === 2, 'add enrolled member by student ID');
  ok(!('email' in addB.d.group.members[0]), 'peers do not see emails');
  ok((await call('POST', `/groups/${g1}/members`, { identifier: 'bilal@uni.edu' }, ta)).s === 404, 'already-grouped student -> generic 404');
  ok((await call('POST', `/groups/${g1}/members`, { identifier: 'prof@example.edu' }, ta)).s === 404, 'cannot add admin');
  ok((await call('POST', `/groups/${g1}/members`, { identifier: 'chen@uni.edu' }, tc)).s === 403, 'non-member cannot add to group');
  const G2 = await call('POST', '/groups', { courseId: c1, name: 'Team Beta' }, tc);
  const g2 = G2.d.group.id;

  // Assignments: group + individual + overdue
  const due = new Date(Date.now() + 864e5).toISOString();
  const pastDue = new Date(Date.now() - 864e5).toISOString();
  const base = { courseId: c1, title: 'Essay 1', description: 'Write it', dueDate: due, onedriveLink: 'https://1drv.ms/f/s!abc', submissionType: 'group', audience: 'all', groupIds: [] };
  ok((await call('POST', '/assignments', { ...base, onedriveLink: 'https://evil.com/x' }, tp)).s === 400, 'non-OneDrive link rejected');
  ok((await call('POST', '/assignments', { ...base, onedriveLink: 'https://1drv.ms.evil.com/x' }, tp)).s === 400, 'look-alike host rejected');
  ok((await call('POST', '/assignments', base, ta)).s === 403, 'student cannot create assignment');
  ok((await call('POST', '/assignments', { ...base, audience: 'selected', groupIds: [] }, tp)).s === 400, 'selected audience needs groups');
  const A1 = await call('POST', '/assignments', base, tp);
  const A2 = await call('POST', '/assignments', { ...base, title: 'Lab 2', audience: 'selected', groupIds: [g2, g2.toUpperCase()] }, tp);
  const A3 = await call('POST', '/assignments', { ...base, title: 'Quiz 1 (Solo)', submissionType: 'individual', dueDate: pastDue }, tp);
  ok(A1.s === 201 && A2.s === 201 && A3.s === 201, 'admin creates group (all + selected) & individual assignments');
  const a1 = A1.d.id, a2 = A2.d.id, a3 = A3.d.id;

  const courseViewA = await call('GET', `/courses/${c1}`, null, ta);
  ok(courseViewA.s === 200 && courseViewA.d.assignments.length === 2, 'Team Alpha sees Essay 1 + Quiz 1 (not Lab 2)');
  const courseViewC = await call('GET', `/courses/${c1}`, null, tc);
  ok(courseViewC.s === 200 && courseViewC.d.assignments.length === 3, 'Team Beta sees all 3 assignments');

  // Leader-only group two-step confirmation!
  ok((await call('POST', `/assignments/${a1}/confirm/start`, null, tb)).s === 403, 'non-leader teammate blocked from acknowledging group submission');
  ok((await call('POST', `/assignments/${a1}/confirm`, { token: 'forged' }, ta)).s === 400, 'confirm without step-1 token -> 400');
  const st = await call('POST', `/assignments/${a1}/confirm/start`, null, ta);
  ok(st.s === 200 && st.d.token, 'group leader step 1 returns confirmation token');
  ok((await call('POST', `/assignments/${a1}/confirm`, { token: st.d.token }, tb)).s === 403, 'non-leader cannot spend leader confirmation token');
  ok((await call('GET', '/auth/me', null, st.d.token)).s === 401, 'confirmation token is not a session token');
  const cf = await call('POST', `/assignments/${a1}/confirm`, { token: st.d.token }, ta);
  ok(cf.s === 201, 'group leader step 2 records group acknowledgment');
  ok((await call('POST', `/assignments/${a1}/confirm/start`, null, ta)).s === 409, 'group already confirmed -> 409');
  ok((await call('POST', `/assignments/${a2}/confirm/start`, null, ta)).s === 404, 'cannot confirm assignment not targeted to your group');

  // Group leader's acknowledgment reflects across ALL group members!
  const courseViewB = await call('GET', `/courses/${c1}`, null, tb);
  const bEssay = courseViewB.d.assignments.find((x) => x.id === a1);
  ok(bEssay.confirmed_by === 'Asha' && bEssay.can_confirm === false, 'leader acknowledgment reflected to teammate Bilal');

  // Individual assignment confirmation (works even for non-leader / ungrouped enrolled student)
  const stInd = await call('POST', `/assignments/${a3}/confirm/start`, null, tb);
  ok(stInd.s === 200 && stInd.d.token, 'individual assignment step 1 succeeds for non-leader student');
  const cfInd = await call('POST', `/assignments/${a3}/confirm`, { token: stInd.d.token }, tb);
  ok(cfInd.s === 201, 'individual assignment step 2 records student submission');
  ok((await call('POST', `/assignments/${a3}/confirm/start`, null, tb)).s === 409, 'duplicate individual confirmation -> 409');

  // Analytics & Status Filtering (submitted / pending / overdue)
  let an = await call('GET', '/admin/analytics', null, tp);
  let r1 = an.d.assignments.find((x) => x.id === a1);
  let r3 = an.d.assignments.find((x) => x.id === a3);
  ok(r1.targeted === 2 && r1.confirmed === 1, 'group analytics: 1 of 2 groups confirmed', JSON.stringify(r1));
  ok(r3.targeted === 3 && r3.confirmed === 1, 'individual analytics: 1 of 3 students confirmed', JSON.stringify(r3));
  ok(an.d.totals.courses === 2 && an.d.totals.students === 3 && an.d.totals.groups === 3, 'analytics totals include courses');

  const statAll = await call('GET', `/admin/assignments/${a1}/status`, null, tp);
  const statSub = await call('GET', `/admin/assignments/${a1}/status?status=submitted`, null, tp);
  const statPen = await call('GET', `/admin/assignments/${a1}/status?status=pending`, null, tp);
  ok(statAll.s === 200 && statAll.d.counts.submitted === 1 && statAll.d.counts.pending === 1, 'group status counts accurate');
  ok(statSub.d.items.length === 1 && statSub.d.items[0].confirmed_by === 'Asha', 'status=submitted filter returns confirmed group');
  ok(statPen.d.items.length === 1 && statPen.d.items[0].status === 'pending', 'status=pending filter returns waiting group');

  const indOverdue = await call('GET', `/admin/assignments/${a3}/status?status=overdue`, null, tp);
  ok(indOverdue.s === 200 && indOverdue.d.counts.submitted === 1 && indOverdue.d.counts.overdue === 2 && indOverdue.d.items.length === 2, 'individual status=overdue filter works');
  ok((await call('GET', `/admin/assignments/00000000-0000-4000-8000-000000000000/status`, null, tp)).s === 404, 'status of missing assignment -> 404');

  const studs = await call('GET', `/admin/students?courseId=${c1}`, null, tp);
  ok(studs.d.students.length === 3 && studs.d.students.find((s) => s.name === 'Bilal').done === 2, 'student-wise combines individual + group progress', JSON.stringify(studs.d.students));

  // Re-target the confirmed assignment away from Team Alpha: its confirmation must stop counting.
  ok((await call('PUT', `/assignments/${a1}`, { ...base, audience: 'selected', groupIds: [g2] }, tp)).s === 200, 'edit assignment audience');
  an = await call('GET', '/admin/analytics', null, tp);
  r1 = an.d.assignments.find((x) => x.id === a1);
  ok(r1.targeted === 1 && r1.confirmed === 0, 'un-targeted group confirmation no longer counted', JSON.stringify(r1));
  const alpha = an.d.groups.find((g) => g.id === g1);
  ok(alpha.done <= alpha.due, 'group done never exceeds due', JSON.stringify(alpha));
  await call('PUT', `/assignments/${a1}`, base, tp); // back to all
  ok((await call('DELETE', '/assignments/00000000-0000-4000-8000-000000000000', null, tp)).s === 404, 'delete missing assignment -> 404');

  // Race: two simultaneous "create group" calls in same course never produce a 500.
  const D = await reg('Dev', 'dev@uni.edu', 'S-004');
  await call('POST', '/courses/join', { joinCode: 'SE101' }, D.d.token);
  const race = await Promise.all([call('POST', '/groups', { courseId: c1, name: 'R1' }, D.d.token), call('POST', '/groups', { courseId: c1, name: 'R2' }, D.d.token)]);
  ok(race.map((x) => x.s).sort().join() === '201,409', 'concurrent group create -> 201 + 409', race.map((x) => x.s).join());

  // Unenrolling a student revokes course access and cleans up their empty unconfirmed course group.
  ok((await call('DELETE', `/courses/${c1}/enroll/${D.d.user.id}`, null, tp)).s === 204, 'admin unenrolls student from course');
  ok((await call('GET', `/courses/${c1}`, null, D.d.token)).s === 403, 'unenrolled student loses course access');
  ok((await call('DELETE', `/courses/${c1}/enroll/${D.d.user.id}`, null, tp)).s === 404, 'unenrolling again -> 404');

  // Member management.
  ok((await call('DELETE', `/groups/${g1}/members/${A.d.user.id}`, null, tb)).s === 403, 'non-leader cannot remove others');
  ok((await call('DELETE', `/groups/${g1}/members/${A.d.user.id}`, null, ta)).s === 409, 'leader cannot leave while others remain');
  const leave = await call('DELETE', `/groups/${g1}/members/${B.d.user.id}`, null, tb);
  ok(leave.s === 200 && leave.d.group === null, 'member leaves group');
  ok((await call('DELETE', `/groups/${g1}/members/${A.d.user.id}`, null, ta)).s === 409, 'group with confirmations cannot be deleted');

  // Deleting a user who confirmed (and led the group) keeps the group and submission.
  await db.query(`delete from users where email='asha@uni.edu'`);
  const sub = await db.query(`select confirmed_by from submissions where assignment_id=$1`, [a1]);
  ok(sub.rows.length === 1 && sub.rows[0].confirmed_by === null, 'deleting a confirmer keeps the submission', JSON.stringify(sub.rows));
  const grp = await db.query(`select leader_id from groups where id=$1`, [g1]);
  ok(grp.rows.length === 1 && grp.rows[0].leader_id === null, 'deleting the group leader keeps the group');

  // requireAuth loads live user + role from DB: deleted user -> 401, demoted admin -> 403.
  ok((await call('GET', '/assignments', null, ta)).s === 401, 'deleted user token rejected on protected route');
  ok((await call('GET', '/groups/mine', null, ta)).s === 401, 'deleted user token rejected on student route');
  await db.query(`update users set role='student' where email='prof@example.edu'`);
  ok((await call('GET', '/admin/analytics', null, tp)).s === 403, 'demoted admin token loses admin access immediately');
  await db.query(`update users set role='admin' where email='prof@example.edu'`);

  const bad = await call('POST', '/auth/login', { email: 'nobody@uni.edu', password: 'whatever' });
  ok(bad.d.error === 'Email or password is incorrect', 'generic login error', JSON.stringify(bad));

  // Per-email login limiter: 5 failed attempts allowed, 6th gets generic 429 regardless of email casing.
  for (let i = 0; i < 5; i++) {
    const res = await call('POST', '/auth/login', { email: i % 2 ? 'LOCKOUT@uni.edu' : 'lockout@uni.edu', password: 'wrong' });
    ok(res.s === 401, `login failure ${i + 1}/5 -> 401`, JSON.stringify(res));
  }
  const locked = await call('POST', '/auth/login', { email: 'Lockout@Uni.edu', password: 'wrong' });
  ok(locked.s === 429 && locked.d.error === 'Too many login attempts. Try again later.', '6th failed login for same email -> generic 429', JSON.stringify(locked));
  const other = await call('POST', '/auth/login', { email: 'other@uni.edu', password: 'wrong' });
  ok(other.s === 401, 'per-email lockout does not block other emails', JSON.stringify(other));

  // Trust proxy (2 hops: Browser -> Vercel -> Render): two different clients behind the same proxy
  // IP must get separate IP rate-limit buckets on POST /auth/login.
  const proxyIp = '76.76.21.21';
  const xffA = { 'X-Forwarded-For': `198.51.100.10, ${proxyIp}` };
  const xffB = { 'X-Forwarded-For': `198.51.100.20, ${proxyIp}` };
  const burstA = await Promise.all(
    Array.from({ length: 25 }, (_, i) => call('POST', '/auth/login', { email: `ipa-${i}@uni.edu`, password: '' }, null, xffA))
  );
  ok(burstA.every((r) => r.s === 400), '25 login requests from Client A within IP limit', burstA.map((r) => r.s).join(','));
  const blockedA = await call('POST', '/auth/login', { email: 'ipa-26@uni.edu', password: '' }, null, xffA);
  ok(blockedA.s === 429, '26th login request from Client A hits IP rate limit (429)', JSON.stringify(blockedA));
  const allowedB = await call('POST', '/auth/login', { email: 'ipb-1@uni.edu', password: 'wrong' }, null, xffB);
  ok(allowedB.s === 401, 'Client B behind same proxy IP gets its own rate-limit bucket (not 429)', JSON.stringify(allowedB));
} catch (e) {
  fail++; console.error(e);
} finally {
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) console.log('--- api logs ---\n' + logs);
  api.kill();
  if (server) { await server.stop(); await db.close(); } else { await db.end(); }
  process.exit(fail ? 1 : 0);
}
