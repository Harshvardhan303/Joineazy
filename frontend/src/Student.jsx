import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { Badge, Btn, CheckIcon, Err, Field, Panel, ProgressBar, SkeletonCards, Stat, Strip, Toast, fmt, timeLeft } from './ui';

function GroupPanel({ courseId, group, me, reload, onToast }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn, successMsg) => {
    setErr(''); setBusy(true);
    try {
      await fn();
      setV('');
      await reload();
      if (successMsg) onToast(successMsg);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  const createGroup = (e) => {
    e.preventDefault();
    run(() => api('/groups', { method: 'POST', body: { courseId, name: v } }), 'Group created — you are the group leader');
  };
  const addMember = (e) => {
    e.preventDefault();
    run(() => api(`/groups/${group.id}/members`, { method: 'POST', body: { identifier: v } }), 'Teammate added to group');
  };
  const remove = (m) => {
    const self = m.id === me.id;
    const msg = self ? (group.members.length === 1 ? 'Leave and delete this group?' : 'Leave this group?') : `Remove ${m.name} from the group?`;
    if (confirm(msg)) run(() => api(`/groups/${group.id}/members/${m.id}`, { method: 'DELETE' }), self ? 'Left group' : `Removed ${m.name}`);
  };

  if (!group) {
    return (
      <Panel>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-bold">Course group</h2>
          <Badge tone="neutral">Optional for solo</Badge>
        </div>
        <p className="text-sm text-moss mt-1">
          Create a group for group assignments (you become the group leader), or wait for a teammate in this course to add you.
        </p>
        <form onSubmit={createGroup} className="mt-4 space-y-3">
          <Field label="Group name" placeholder="e.g. Team Alpha" value={v} onChange={(e) => setV(e.target.value)} required minLength={2} maxLength={40} />
          <Err msg={err} />
          <Btn busy={busy} className="w-full">Create group</Btn>
        </form>
      </Panel>
    );
  }

  return (
    <Panel>
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">{group.name}</h2>
          <p className="text-xs text-moss">{group.members.length} member{group.members.length === 1 ? '' : 's'}</p>
        </div>
        {group.isLeader && <Badge tone="spruce">Leader</Badge>}
      </div>
      <ul className="mt-3 divide-y divide-spruce/10">
        {group.members.map((m) => (
          <li key={m.id} className="py-2 text-sm flex items-center justify-between gap-2">
            <span className="min-w-0 truncate">
              <span className="font-medium">{m.name}</span>
              {m.is_leader && <span className="ml-1.5 rounded bg-spruce/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-spruce">leader</span>}
              {m.id === me.id && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-moss">you</span>}
            </span>
            <span className="flex items-center gap-2.5 shrink-0">
              <span className="text-xs text-moss">{m.student_id || ''}</span>
              {(m.id === me.id || (group.isLeader && !m.is_leader)) && (
                <button type="button" disabled={busy} onClick={() => remove(m)} className="text-xs underline underline-offset-2 text-rose disabled:opacity-50">
                  {m.id === me.id ? 'Leave' : 'Remove'}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <form onSubmit={addMember} className="mt-4 space-y-3">
        <Field label="Add an enrolled teammate" placeholder="Email or student ID" value={v} onChange={(e) => setV(e.target.value)} required minLength={3} />
        <Err msg={err} />
        <Btn kind="outline" busy={busy} className="w-full">Add to group</Btn>
      </form>
    </Panel>
  );
}

// Server-enforced two-step confirmation for both individual and leader-only group submissions.
function Confirm({ a, groupName, reload, onSuccess }) {
  const [step, setStep] = useState(0);
  const [token, setTok] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const call = async (fn) => {
    setErr(''); setBusy(true);
    try { await fn(); } catch (x) { setErr(x.message); setStep(0); setTok(null); } finally { setBusy(false); }
  };
  const start = () => call(async () => {
    const d = await api(`/assignments/${a.id}/confirm/start`, { method: 'POST' });
    setTok(d.token); setStep(2);
  });
  const finish = () => call(async () => {
    await api(`/assignments/${a.id}/confirm`, { method: 'POST', body: { token } });
    await reload();
    onSuccess(a.id, a.submission_type === 'group' ? `Acknowledged for ${groupName} — reflected to all members` : `Submitted "${a.title}"`);
  });

  if (step === 0) {
    return (
      <div className="space-y-1.5">
        <Btn onClick={() => setStep(1)}>
          {a.submission_type === 'group' ? 'Acknowledge group submission' : 'Mark as submitted'}
        </Btn>
        <Err msg={err} />
      </div>
    );
  }
  if (step === 1) {
    return (
      <div className="w-full rounded-xl border border-spruce/20 bg-celadon/40 p-3.5 space-y-2.5 animate-fade-up">
        <p className="text-sm font-semibold">
          {a.submission_type === 'group'
            ? `Did ${groupName} finish uploading its work to OneDrive?`
            : 'Did you upload your work to OneDrive?'}
        </p>
        <div className="flex flex-wrap gap-2">
          <Btn busy={busy} onClick={start}>Yes, I have submitted</Btn>
          <Btn kind="outline" onClick={() => setStep(0)}>Not yet</Btn>
        </div>
      </div>
    );
  }
  return (
    <div className="w-full rounded-xl border border-rose/30 bg-rose/5 p-3.5 space-y-2.5 animate-fade-up">
      <p className="text-sm">
        {a.submission_type === 'group'
          ? <>As group leader, this acknowledges submission for <b>{groupName}</b> and updates all teammates. It cannot be undone.</>
          : <>This confirms your individual submission for <b>{a.title}</b>. It cannot be undone.</>}
      </p>
      <div className="flex flex-wrap gap-2">
        <Btn kind="rose" busy={busy} onClick={finish}>{busy ? 'Confirming…' : 'Confirm submission'}</Btn>
        <Btn kind="outline" onClick={() => { setStep(1); setTok(null); }}>Go back</Btn>
      </div>
    </div>
  );
}

function StudentCourse({ me, courseId, navigate }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('all');
  const [justDone, setJustDone] = useState(null);
  const [toast, setToast] = useState('');

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 4000); };
  const load = useCallback(() =>
    api(`/courses/${courseId}`)
      .then((d) => { setData(d); setErr(''); })
      .catch((x) => setErr(x.message)), [courseId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (data?.course) document.title = `${data.course.code} — Handin`; }, [data]);

  if (err) {
    return (
      <div className="space-y-4">
        <Btn kind="outline" onClick={() => navigate('/student')}>← Back to courses</Btn>
        <Err msg={err} />
      </div>
    );
  }
  if (!data) return <SkeletonCards count={3} />;

  const { course, group, assignments, progress } = data;
  const visible = assignments.filter((a) => {
    if (filter === 'individual') return a.submission_type === 'individual';
    if (filter === 'group') return a.submission_type === 'group';
    if (filter === 'pending') return !a.confirmed_at;
    if (filter === 'confirmed') return Boolean(a.confirmed_at);
    return true;
  });

  return (
    <div className="space-y-6 animate-fade-up">
      <button type="button" onClick={() => navigate('/student')} className="text-sm font-semibold text-moss hover:text-spruce underline underline-offset-4">
        ← Back to all courses
      </button>

      <Panel className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="spruce">{course.code}</Badge>
              <span className="text-xs font-semibold text-moss">{course.term}</span>
              <span className="text-xs text-moss">· {course.professor_name}</span>
            </div>
            <h1 className="mt-2 text-3xl md:text-4xl font-bold">{course.title}</h1>
            {course.description && <p className="mt-1 text-sm text-moss max-w-2xl">{course.description}</p>}
          </div>
          <div className="text-right">
            <div className="font-display text-2xl font-bold">{progress.done}/{progress.total}</div>
            <div className="text-xs text-moss">assignments confirmed</div>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2 items-center pt-1">
          <ProgressBar done={progress.done} total={progress.total} label={`${progress.done} of ${progress.total} completed${progress.overdue ? ` · ${progress.overdue} past due` : ''}`} />
          <Strip done={progress.done} total={progress.total} label={`${progress.done} of ${progress.total} confirmed`} />
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr] items-start">
        <GroupPanel courseId={course.id} group={group} me={me} reload={load} onToast={showToast} />

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter assignments">
            {[['all', 'All'], ['individual', 'Individual'], ['group', 'Group'], ['pending', 'Pending'], ['confirmed', 'Confirmed']].map(([k, label]) => (
              <button key={k} type="button" onClick={() => setFilter(k)}
                className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${filter === k ? 'bg-spruce text-celadon' : 'border border-spruce/25 bg-paper hover:bg-spruce/10'}`}>
                {label}
              </button>
            ))}
          </div>

          {!visible.length && (
            <Panel>
              <p className="text-sm text-moss">
                {assignments.length ? 'No assignments match this filter.' : 'No assignments posted in this course yet.'}
              </p>
            </Panel>
          )}

          {visible.map((a) => {
            const overdue = !a.confirmed_at && new Date(a.due_date) < new Date();
            const isGroup = a.submission_type === 'group';
            const popNow = justDone === a.id;
            return (
              <Panel key={a.id} className={popNow ? 'ring-2 ring-rose/40' : ''}>
                <div className="flex flex-wrap justify-between gap-2 items-start">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={isGroup ? 'spruce' : 'moss'}>{isGroup ? 'Group' : 'Individual'}</Badge>
                      <span className={`text-xs font-semibold ${overdue ? 'text-rose' : 'text-moss'}`}>{timeLeft(a.due_date)}</span>
                    </div>
                    <h3 className="text-xl font-bold">{a.title}</h3>
                  </div>
                  {a.confirmed_at
                    ? <Badge tone="rose" icon animate={popNow}>Acknowledged</Badge>
                    : overdue ? <Badge tone="citron">Past due</Badge>
                    : <Badge tone="neutral">Pending</Badge>}
                </div>

                <p className="text-xs text-moss mt-1">Deadline: {fmt(a.due_date)}</p>
                {a.description && <p className="mt-3 text-sm whitespace-pre-line">{a.description}</p>}

                <div className="mt-4 pt-3 border-t border-spruce/10 flex flex-wrap items-center justify-between gap-3">
                  <a href={a.onedrive_link} target="_blank" rel="noopener noreferrer nofollow" className="text-sm font-semibold underline underline-offset-4 hover:text-moss">
                    Open OneDrive folder ↗
                  </a>

                  {a.confirmed_at ? (
                    <div className={`inline-flex items-center gap-2 rounded-lg bg-rose/10 px-3 py-1.5 text-xs font-semibold text-spruce ${popNow ? 'animate-pop' : ''}`}>
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-rose text-white"><CheckIcon className="h-3 w-3" /></span>
                      <span>
                        Confirmed by {a.confirmed_by || 'a former member'} on {fmt(a.confirmed_at)}
                        {isGroup && group ? ` · Reflected for all ${group.members.length} members of ${group.name}` : ''}
                      </span>
                    </div>
                  ) : !isGroup ? (
                    <Confirm a={a} groupName="" reload={load} onSuccess={(id, msg) => { setJustDone(id); showToast(msg); }} />
                  ) : !group ? (
                    <span className="text-xs font-medium text-moss">Create or join a group in this course to track group submissions</span>
                  ) : group.isLeader ? (
                    <Confirm a={a} groupName={group.name} reload={load} onSuccess={(id, msg) => { setJustDone(id); showToast(msg); }} />
                  ) : (
                    <div className="rounded-lg border border-spruce/20 bg-celadon/40 px-3 py-1.5 text-xs text-spruce">
                      Only group leader <b>{group.leaderName || 'your leader'}</b> can acknowledge this submission. Once they confirm, it updates automatically for you.
                    </div>
                  )}
                </div>
              </Panel>
            );
          })}
        </div>
      </div>

      <Toast msg={toast} onClose={() => setToast('')} />
    </div>
  );
}

export default function Student({ me, courseId, navigate }) {
  const [courses, setCourses] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [joinCode, setJoinCode] = useState('');
  const [err, setErr] = useState('');
  const [joinErr, setJoinErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3500); };
  const load = useCallback(() =>
    Promise.all([api('/courses'), api('/courses/catalog')])
      .then(([mine, cat]) => { setCourses(mine.courses); setCatalog(cat.courses); setErr(''); })
      .catch((x) => setErr(x.message)), []);

  useEffect(() => { if (!courseId) load(); }, [courseId, load]);

  if (courseId) return <StudentCourse me={me} courseId={courseId} navigate={navigate} />;

  const enrollByCode = async (code) => {
    setJoinErr(''); setBusy(true);
    try {
      const d = await api('/courses/join', { method: 'POST', body: { joinCode: code } });
      setJoinCode('');
      await load();
      showToast(`Enrolled in ${d.course.code} — ${d.course.title}`);
    } catch (x) { setJoinErr(x.message); } finally { setBusy(false); }
  };

  if (err) return <Err msg={err} />;
  if (!courses) return <SkeletonCards count={3} />;

  const totalA = courses.reduce((n, c) => n + c.total_assignments, 0);
  const doneA = courses.reduce((n, c) => n + c.completed_assignments, 0);
  const overdueA = courses.reduce((n, c) => n + c.overdue_assignments, 0);
  const available = catalog.filter((c) => !c.enrolled);

  return (
    <div className="space-y-8 animate-fade-up">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold">My courses</h1>
          <p className="text-sm text-moss mt-1">Select a course card to view assignments, manage your course group, and confirm submissions.</p>
        </div>
        <Strip done={doneA} total={totalA} label={`${doneA} of ${totalA} assignments confirmed`} />
      </header>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat value={courses.length} label="Enrolled courses" />
        <Stat value={totalA} label="Total assignments" />
        <Stat value={doneA} label="Confirmed" />
        <Stat value={overdueA} label="Past due" />
      </div>

      {!courses.length ? (
        <Panel>
          <h2 className="text-xl font-bold">No courses enrolled yet</h2>
          <p className="text-sm text-moss mt-1">Enter a course join code below or pick an available course to get started.</p>
        </Panel>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => {
            const allDone = c.total_assignments > 0 && c.completed_assignments === c.total_assignments;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => navigate(`/courses/${c.id}`)}
                className="text-left bg-paper border border-spruce/15 rounded-[4px_28px_4px_4px] p-5 flex flex-col justify-between gap-4 hover:border-spruce/50 hover:-translate-y-0.5 hover:shadow-md transition-all group"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="spruce">{c.code}</Badge>
                    {allDone ? <Badge tone="rose" icon>All done</Badge>
                      : c.overdue_assignments > 0 ? <Badge tone="citron">{c.overdue_assignments} past due</Badge>
                      : <span className="text-xs text-moss">{c.term}</span>}
                  </div>
                  <h2 className="text-xl font-bold group-hover:text-moss transition-colors">{c.title}</h2>
                  {c.description && <p className="text-xs text-moss line-clamp-2">{c.description}</p>}
                  <div className="text-xs text-moss pt-1">
                    {c.professor_name} · {c.group_name ? <>Group: <b>{c.group_name}</b>{c.is_leader ? ' (Leader)' : ''}</> : 'No group yet'}
                  </div>
                </div>
                <div className="space-y-2.5 pt-2 border-t border-spruce/10">
                  <ProgressBar done={c.completed_assignments} total={c.total_assignments} label={`${c.completed_assignments}/${c.total_assignments} submitted`} />
                  <div className="text-xs font-semibold text-spruce group-hover:translate-x-0.5 transition-transform">
                    Open assignments →
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold">Join a course</h2>
            <p className="text-sm text-moss">Use a join code from your professor or enroll directly from available courses.</p>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); enrollByCode(joinCode); }} className="flex flex-wrap items-end gap-2">
            <Field label="Course join code" placeholder="e.g. CS101" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} required minLength={2} maxLength={20} />
            <Btn busy={busy}>Join course</Btn>
          </form>
        </div>
        <Err msg={joinErr} />
        {available.length > 0 && (
          <div className="pt-2 border-t border-spruce/10">
            <p className="text-xs font-semibold uppercase tracking-wide text-moss mb-2">Available courses</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {available.map((c) => (
                <div key={c.id} className="rounded-xl border border-spruce/15 bg-white/70 p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-moss">{c.code} · {c.term}</div>
                    <div className="font-semibold text-sm truncate">{c.title}</div>
                  </div>
                  <Btn kind="outline" busy={busy} onClick={() => enrollByCode(c.join_code)}>Enroll</Btn>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>

      <Toast msg={toast} onClose={() => setToast('')} />
    </div>
  );
}
