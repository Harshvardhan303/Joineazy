import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { Badge, Bars, Btn, Err, Field, Loading, Panel, ProgressBar, Ring, SkeletonCards, Stat, Strip, Toast, fmt, timeLeft } from './ui';

const toLocal = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const blankCourse = { code: '', title: '', term: 'Fall 2026', joinCode: '', description: '' };
const blankAssign = { title: '', description: '', due: '', link: '', submissionType: 'group', audience: 'all', groupIds: [] };

function useLoad(fn, deps = []) {
  const [data, setData] = useState(null), [err, setErr] = useState('');
  const reload = useCallback(() => fn().then((d) => { setData(d); setErr(''); }).catch((x) => setErr(x.message)), deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, err, reload };
}

function StatusBadge({ status }) {
  if (status === 'submitted') return <Badge tone="rose" icon>Submitted</Badge>;
  if (status === 'overdue') return <Badge tone="citron">Past due</Badge>;
  return <Badge tone="neutral">Pending</Badge>;
}

// Per-course professor workspace: Assignments (Individual/Group), Submissions with status filtering, Enrolled students.
function ProfessorCourse({ courseId, navigate }) {
  const { data, err, reload } = useLoad(() => api(`/courses/${courseId}`), [courseId]);
  const [subTab, setSubTab] = useState('Assignments');
  const [typeFilter, setTypeFilter] = useState('all');
  const [f, setF] = useState(blankAssign), [editing, setEditing] = useState(null), [formErr, setFormErr] = useState(''), [busy, setBusy] = useState(false);
  const [selAid, setSelAid] = useState(''), [statusFilter, setStatusFilter] = useState('all'), [track, setTrack] = useState(null), [trackErr, setTrackErr] = useState('');
  const [enrollId, setEnrollId] = useState(''), [enrollErr, setEnrollErr] = useState('');
  const [toast, setToast] = useState('');

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3500); };

  useEffect(() => { if (data?.course) document.title = `${data.course.code} — Professor — Handin`; }, [data]);
  useEffect(() => { if (data?.assignments?.[0] && !selAid) setSelAid(data.assignments[0].id); }, [data, selAid]);

  useEffect(() => {
    if (subTab !== 'Submissions' || !selAid) return;
    setTrack(null);
    api(`/admin/assignments/${selAid}/status?status=${statusFilter}`)
      .then((d) => { setTrack(d); setTrackErr(''); })
      .catch((x) => setTrackErr(x.message));
  }, [subTab, selAid, statusFilter]);

  if (err) {
    return (
      <div className="space-y-4">
        <Btn kind="outline" onClick={() => navigate('/professor')}>← Back to courses</Btn>
        <Err msg={err} />
      </div>
    );
  }
  if (!data) return <SkeletonCards count={3} />;

  const { course, students, groups, assignments } = data;
  const totalExp = assignments.reduce((n, a) => n + a.targeted, 0);
  const totalConf = assignments.reduce((n, a) => n + a.confirmed, 0);

  const saveAssignment = async (e) => {
    e.preventDefault(); setFormErr(''); setBusy(true);
    try {
      await api(editing ? `/assignments/${editing}` : '/assignments', {
        method: editing ? 'PUT' : 'POST',
        body: {
          courseId: course.id,
          title: f.title,
          description: f.description,
          dueDate: new Date(f.due).toISOString(),
          onedriveLink: f.link,
          submissionType: f.submissionType,
          audience: f.submissionType === 'individual' ? 'all' : f.audience,
          groupIds: f.submissionType === 'group' && f.audience === 'selected' ? f.groupIds : [],
        },
      });
      setF(blankAssign); setEditing(null);
      await reload();
      showToast(editing ? 'Assignment updated' : 'Assignment posted');
    } catch (x) { setFormErr(x.message); } finally { setBusy(false); }
  };

  const editAssign = (a) => {
    setFormErr(''); setEditing(a.id);
    setF({ title: a.title, description: a.description, due: toLocal(a.due_date), link: a.onedrive_link, submissionType: a.submission_type, audience: a.audience, groupIds: a.group_ids || [] });
    window.scrollTo(0, 0);
  };

  const removeAssign = async (a) => {
    if (!confirm(`Delete "${a.title}" and all of its submissions?`)) return;
    try {
      await api(`/assignments/${a.id}`, { method: 'DELETE' });
      if (editing === a.id) { setEditing(null); setF(blankAssign); }
      if (selAid === a.id) setSelAid('');
      await reload();
      showToast('Assignment deleted');
    } catch (x) { setFormErr(x.message); }
  };

  const toggleGroup = (id) => setF({ ...f, groupIds: f.groupIds.includes(id) ? f.groupIds.filter((x) => x !== id) : [...f.groupIds, id] });

  const enrollStudent = async (e) => {
    e.preventDefault(); setEnrollErr(''); setBusy(true);
    try {
      const d = await api(`/courses/${course.id}/enroll`, { method: 'POST', body: { identifier: enrollId } });
      setEnrollId('');
      await reload();
      showToast(`Enrolled ${d.student.name}`);
    } catch (x) { setEnrollErr(x.message); } finally { setBusy(false); }
  };

  const unenrollStudent = async (s) => {
    if (!confirm(`Remove ${s.name} from ${course.code}?`)) return;
    setEnrollErr(''); setBusy(true);
    try {
      await api(`/courses/${course.id}/enroll/${s.id}`, { method: 'DELETE' });
      await reload();
      showToast(`Removed ${s.name} from ${course.code}`);
    } catch (x) { setEnrollErr(x.message); } finally { setBusy(false); }
  };

  const visibleAssignments = assignments.filter((a) => typeFilter === 'all' || a.submission_type === typeFilter);

  return (
    <div className="space-y-6 animate-fade-up">
      <button type="button" onClick={() => navigate('/professor')} className="text-sm font-semibold text-moss hover:text-spruce underline underline-offset-4">
        ← Back to all courses
      </button>

      <Panel className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="spruce">{course.code}</Badge>
              <Badge tone="moss">Join code: {course.join_code}</Badge>
              <span className="text-xs font-semibold text-moss">{course.term}</span>
            </div>
            <h1 className="mt-2 text-3xl md:text-4xl font-bold">{course.title}</h1>
            {course.description && <p className="mt-1 text-sm text-moss max-w-2xl">{course.description}</p>}
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-celadon/60 px-3 py-2"><div className="font-display text-xl font-bold">{students.length}</div><div className="text-[11px] text-moss">Students</div></div>
            <div className="rounded-lg bg-celadon/60 px-3 py-2"><div className="font-display text-xl font-bold">{groups.length}</div><div className="text-[11px] text-moss">Groups</div></div>
            <div className="rounded-lg bg-celadon/60 px-3 py-2"><div className="font-display text-xl font-bold">{assignments.length}</div><div className="text-[11px] text-moss">Tasks</div></div>
          </div>
        </div>
        <ProgressBar done={totalConf} total={totalExp} label={`${totalConf} of ${totalExp} expected submissions acknowledged`} />
      </Panel>

      <nav className="flex flex-wrap gap-2" aria-label="Course sections">
        {['Assignments', 'Submissions', 'Students'].map((t) => (
          <button key={t} type="button" onClick={() => setSubTab(t)} aria-current={subTab === t ? 'page' : undefined}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${subTab === t ? 'bg-spruce text-celadon' : 'border border-spruce/30 bg-paper hover:bg-spruce/10'}`}>
            {t === 'Submissions' ? 'Submissions & Filters' : t === 'Students' ? `Enrolled Students (${students.length})` : `Assignments (${assignments.length})`}
          </button>
        ))}
      </nav>

      {subTab === 'Assignments' && (
        <div className="space-y-6">
          <Panel>
            <h2 className="text-xl font-bold">{editing ? 'Edit assignment' : 'Post new assignment'}</h2>
            <form onSubmit={saveAssignment} className="mt-4 grid gap-4 md:grid-cols-2">
              <Field label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} maxLength={120} placeholder="e.g. Architecture Design Report" />
              <Field label="Deadline" type="datetime-local" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} required />
              <div className="md:col-span-2">
                <Field label="OneDrive link" type="url" placeholder="https://1drv.ms/..." value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} required hint="Must be an https OneDrive or SharePoint link." />
              </div>
              <label htmlFor="assign-desc" className="md:col-span-2 text-sm font-semibold">
                Description
                <textarea id="assign-desc" name="description" rows={3} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })}
                  className="mt-1 w-full rounded-md border border-spruce/30 bg-white px-3 py-2 font-normal" placeholder="Submission format, rubric notes, or folder instructions…" />
              </label>

              <fieldset className="text-sm space-y-2">
                <legend className="font-semibold">Submission type</legend>
                <div className="flex flex-wrap gap-3">
                  <label className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 cursor-pointer ${f.submissionType === 'group' ? 'bg-spruce text-celadon border-spruce' : 'border-spruce/30 bg-white'}`}>
                    <input type="radio" name="submissionType" className="sr-only" checked={f.submissionType === 'group'} onChange={() => setF({ ...f, submissionType: 'group' })} />
                    Group (leader acknowledges)
                  </label>
                  <label className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 cursor-pointer ${f.submissionType === 'individual' ? 'bg-spruce text-celadon border-spruce' : 'border-spruce/30 bg-white'}`}>
                    <input type="radio" name="submissionType" className="sr-only" checked={f.submissionType === 'individual'} onChange={() => setF({ ...f, submissionType: 'individual', audience: 'all', groupIds: [] })} />
                    Individual (each student)
                  </label>
                </div>
              </fieldset>

              {f.submissionType === 'group' && (
                <fieldset className="text-sm space-y-2">
                  <legend className="font-semibold">Assign to</legend>
                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="audience" checked={f.audience === 'all'} onChange={() => setF({ ...f, audience: 'all' })} /> All groups</label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="audience" checked={f.audience === 'selected'} onChange={() => setF({ ...f, audience: 'selected' })} /> Specific groups</label>
                  </div>
                  {f.audience === 'selected' && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {groups.map((g) => (
                        <label key={g.id} className={`rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${f.groupIds.includes(g.id) ? 'bg-spruce text-celadon border-spruce' : 'border-spruce/30 bg-white'}`}>
                          <input type="checkbox" className="sr-only" checked={f.groupIds.includes(g.id)} onChange={() => toggleGroup(g.id)} />{g.name}
                        </label>
                      ))}
                      {!groups.length && <span className="text-xs text-moss">No groups created in this course yet.</span>}
                    </div>
                  )}
                </fieldset>
              )}

              <div className="md:col-span-2 space-y-2">
                <Err msg={formErr} />
                <div className="flex flex-wrap gap-2">
                  <Btn busy={busy}>{editing ? 'Save changes' : 'Post assignment'}</Btn>
                  {editing && <Btn type="button" kind="outline" onClick={() => { setEditing(null); setF(blankAssign); setFormErr(''); }}>Cancel</Btn>}
                </div>
              </div>
            </form>
          </Panel>

          {assignments.length > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter course assignments by type">
              {[['all', `All (${assignments.length})`], ['group', `Group (${assignments.filter((a) => a.submission_type === 'group').length})`], ['individual', `Individual (${assignments.filter((a) => a.submission_type === 'individual').length})`]].map(([k, label]) => (
                <button key={k} type="button" onClick={() => setTypeFilter(k)}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${typeFilter === k ? 'bg-spruce text-celadon' : 'border border-spruce/25 bg-paper hover:bg-spruce/10'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}

          {!visibleAssignments.length && <Panel><p className="text-sm text-moss">{assignments.length ? 'No assignments match this filter.' : `No assignments posted in ${course.code} yet.`}</p></Panel>}
          {visibleAssignments.map((a) => (
            <Panel key={a.id}>
              <div className="flex flex-wrap justify-between gap-3 items-start">
                <div className="space-y-2 flex-1 min-w-[240px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={a.submission_type === 'group' ? 'spruce' : 'moss'}>{a.submission_type === 'group' ? 'Group' : 'Individual'}</Badge>
                    <span className="text-xs font-semibold text-moss">{timeLeft(a.due_date)}</span>
                  </div>
                  <h3 className="text-lg font-bold">{a.title}</h3>
                  <p className="text-sm text-moss">
                    Due {fmt(a.due_date)} · {a.submission_type === 'individual' ? `${a.targeted} enrolled student${a.targeted === 1 ? '' : 's'}` : a.audience === 'all' ? 'All groups' : `${a.targeted} selected group${a.targeted === 1 ? '' : 's'}`} · <b>{a.confirmed}/{a.targeted}</b> confirmed
                  </p>
                  <Strip done={a.confirmed} total={a.targeted} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Btn kind="outline" onClick={() => { setSelAid(a.id); setStatusFilter('all'); setSubTab('Submissions'); }}>Track</Btn>
                  <Btn kind="outline" onClick={() => editAssign(a)}>Edit</Btn>
                  <Btn kind="outline" onClick={() => removeAssign(a)}>Delete</Btn>
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}

      {subTab === 'Submissions' && (
        <div className="space-y-4">
          {!assignments.length ? (
            <Panel><p className="text-sm text-moss">Post an assignment first to monitor submissions.</p></Panel>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <select value={selAid} onChange={(e) => { setSelAid(e.target.value); setStatusFilter('all'); }}
                  className="rounded-md border border-spruce/30 bg-white px-3 py-2 text-sm font-semibold" aria-label="Select assignment">
                  {assignments.map((a) => (
                    <option key={a.id} value={a.id}>{a.title} ({a.submission_type === 'group' ? 'Group' : 'Individual'})</option>
                  ))}
                </select>

                {track && (
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter submissions by status">
                    {[['all', 'All'], ['submitted', 'Submitted'], ['pending', 'Pending'], ['overdue', 'Past due']].map(([k, label]) => (
                      <button key={k} type="button" onClick={() => setStatusFilter(k)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${statusFilter === k ? 'bg-spruce text-celadon' : 'border border-spruce/25 bg-paper hover:bg-spruce/10'}`}>
                        {label} ({track.counts[k]})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <Err msg={trackErr} />
              {!track && !trackErr && <Loading />}

              {track && track.assignment.submission_type === 'individual' && (
                <Panel className="overflow-x-auto">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-bold">Individual submissions — {track.assignment.title}</h3>
                    <span className="text-sm font-semibold text-moss">{track.counts.submitted} of {track.counts.all} students submitted</span>
                  </div>
                  <ProgressBar done={track.counts.submitted} total={track.counts.all} />
                  <table className="w-full text-sm mt-4">
                    <thead><tr className="text-left text-moss"><th className="py-2 pr-3">Student</th><th className="pr-3">ID</th><th className="pr-3">Status</th><th>Acknowledged at</th></tr></thead>
                    <tbody>
                      {track.items.map((s) => (
                        <tr key={s.id} className="border-t border-spruce/10">
                          <td className="py-2.5 pr-3"><div className="font-semibold">{s.name}</div><div className="text-xs text-moss">{s.email}</div></td>
                          <td className="py-2.5 pr-3">{s.student_id || '—'}</td>
                          <td className="py-2.5 pr-3"><StatusBadge status={s.status} /></td>
                          <td className="py-2.5 text-moss">{s.confirmed_at ? fmt(s.confirmed_at) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!track.items.length && <p className="text-sm text-moss mt-3">No submissions match this status filter.</p>}
                </Panel>
              )}

              {track && track.assignment.submission_type === 'group' && (
                <div className="space-y-3">
                  <Panel>
                    <ProgressBar done={track.counts.submitted} total={track.counts.all} label={`${track.counts.submitted} of ${track.counts.all} targeted groups acknowledged`} />
                  </Panel>
                  {track.items.map((g) => (
                    <Panel key={g.id}>
                      <div className="flex flex-wrap justify-between gap-2 items-start">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-lg font-bold">{g.name}</h3>
                            {g.leader_name && <span className="text-xs text-moss">Leader: <b>{g.leader_name}</b></span>}
                          </div>
                          {g.confirmed_at && <p className="text-xs text-moss mt-0.5">Acknowledged by <b>{g.confirmed_by || 'a former member'}</b> on {fmt(g.confirmed_at)}</p>}
                        </div>
                        <StatusBadge status={g.status} />
                      </div>
                      <ul className="mt-2.5 grid gap-1 sm:grid-cols-2 text-xs text-moss">
                        {g.members.map((m) => (
                          <li key={m.id} className="rounded bg-celadon/35 px-2.5 py-1.5">
                            <b className="text-spruce">{m.name}</b>{m.isLeader ? ' (Leader)' : ''} · {m.studentId ? `${m.studentId} · ` : ''}{m.email}
                          </li>
                        ))}
                      </ul>
                    </Panel>
                  ))}
                  {!track.items.length && <Panel><p className="text-sm text-moss">No groups match this status filter.</p></Panel>}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {subTab === 'Students' && (
        <div className="space-y-4">
          <Panel>
            <h3 className="text-lg font-bold">Enroll a student in {course.code}</h3>
            <p className="text-xs text-moss mt-0.5">Students can also self-enroll using join code <b>{course.join_code}</b>.</p>
            <form onSubmit={enrollStudent} className="mt-3 flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[220px]">
                <Field label="Student email or ID" placeholder="student@university.edu or CHK-101" value={enrollId} onChange={(e) => setEnrollId(e.target.value)} required minLength={3} />
              </div>
              <Btn busy={busy}>Enroll student</Btn>
            </form>
            <div className="mt-2"><Err msg={enrollErr} /></div>
          </Panel>

          <Panel className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-moss"><th className="py-2 pr-3">Student</th><th className="pr-3">ID</th><th className="pr-3">Group in {course.code}</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id} className="border-t border-spruce/10">
                    <td className="py-2.5 pr-3"><div className="font-semibold">{s.name}</div><div className="text-xs text-moss">{s.email}</div></td>
                    <td className="py-2.5 pr-3">{s.student_id || '—'}</td>
                    <td className="py-2.5 pr-3">
                      {s.group_name ? <span className="font-semibold">{s.group_name}{s.is_leader && <span className="ml-2 rounded bg-spruce/10 px-1.5 py-0.5 text-[10px] font-bold uppercase">Leader</span>}</span>
                        : <Badge tone="citron">Ungrouped</Badge>}
                    </td>
                    <td className="py-2.5 text-right">
                      <button type="button" disabled={busy} onClick={() => unenrollStudent(s)} className="text-xs font-semibold underline underline-offset-2 text-rose disabled:opacity-50">
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!students.length && <p className="text-sm text-moss mt-2">No students enrolled in {course.code} yet.</p>}
          </Panel>
        </div>
      )}

      <Toast msg={toast} onClose={() => setToast('')} />
    </div>
  );
}

// Professor Courses Grid + Create/Edit Course panel
function CoursesTab({ navigate }) {
  const { data, err, reload } = useLoad(() => api('/courses'));
  const [f, setF] = useState(blankCourse), [editing, setEditing] = useState(null), [formErr, setFormErr] = useState(''), [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(''), 3500); };

  if (err) return <Err msg={err} />;
  if (!data) return <SkeletonCards count={3} />;
  const { courses } = data;

  const saveCourse = async (e) => {
    e.preventDefault(); setFormErr(''); setBusy(true);
    try {
      await api(editing ? `/courses/${editing}` : '/courses', { method: editing ? 'PUT' : 'POST', body: f });
      setF(blankCourse); setEditing(null);
      await reload();
      showToast(editing ? 'Course updated' : 'Course created');
    } catch (x) { setFormErr(x.message); } finally { setBusy(false); }
  };

  const removeCourse = async (c) => {
    if (!confirm(`Delete "${c.code} — ${c.title}" and all its assignments and groups?`)) return;
    try {
      await api(`/courses/${c.id}`, { method: 'DELETE' });
      if (editing === c.id) { setEditing(null); setF(blankCourse); }
      await reload();
      showToast('Course deleted');
    } catch (x) { setFormErr(x.message); }
  };

  const totalStudents = courses.reduce((n, c) => n + c.student_count, 0);
  const totalExp = courses.reduce((n, c) => n + c.expected_submissions, 0);
  const totalConf = courses.reduce((n, c) => n + c.confirmed_submissions, 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat value={courses.length} label="Courses taught" />
        <Stat value={totalStudents} label="Course enrollments" />
        <Stat value={courses.reduce((n, c) => n + c.assignment_count, 0)} label="Total assignments" />
        <Stat value={totalExp ? `${Math.round((totalConf / totalExp) * 100)}%` : '0%'} label="Submission rate" />
      </div>

      {!courses.length ? (
        <Panel><p className="text-sm text-moss">Create your first course below to start posting assignments and enrolling students.</p></Panel>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <div key={c.id} className="bg-paper border border-spruce/15 rounded-[4px_28px_4px_4px] p-5 flex flex-col justify-between gap-4 hover:border-spruce/45 hover:shadow-md transition-all animate-fade-up">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone="spruce">{c.code}</Badge>
                  <span className="text-xs font-semibold text-moss">Join: <code>{c.join_code}</code></span>
                </div>
                <button type="button" onClick={() => navigate(`/courses/${c.id}`)} className="text-left block">
                  <h2 className="text-xl font-bold hover:text-moss transition-colors">{c.title}</h2>
                </button>
                {c.description && <p className="text-xs text-moss line-clamp-2">{c.description}</p>}
                <div className="flex flex-wrap gap-3 text-xs text-moss pt-1">
                  <span><b>{c.student_count}</b> student{c.student_count === 1 ? '' : 's'}</span>
                  <span><b>{c.group_count}</b> group{c.group_count === 1 ? '' : 's'}</span>
                  <span><b>{c.assignment_count}</b> task{c.assignment_count === 1 ? '' : 's'}</span>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-spruce/10">
                <ProgressBar done={c.confirmed_submissions} total={c.expected_submissions} label={`${c.confirmed_submissions}/${c.expected_submissions} submissions`} />
                <div className="flex items-center justify-between gap-2">
                  <Btn onClick={() => navigate(`/courses/${c.id}`)} className="!py-1.5 !px-3.5 text-xs">Manage course →</Btn>
                  <div className="flex gap-2 text-xs font-semibold">
                    <button type="button" onClick={() => { setEditing(c.id); setF({ code: c.code, title: c.title, term: c.term, joinCode: c.join_code, description: c.description }); }} className="underline text-moss hover:text-spruce">Edit</button>
                    <button type="button" onClick={() => removeCourse(c)} className="underline text-rose">Delete</button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Panel>
        <h3 className="text-xl font-bold">{editing ? 'Edit course' : 'Create new course'}</h3>
        <form onSubmit={saveCourse} className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Course code" placeholder="e.g. CS-202" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} required />
          <Field label="Course title" placeholder="e.g. Database Systems" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} />
          <Field label="Term" placeholder="Fall 2026" value={f.term} onChange={(e) => setF({ ...f, term: e.target.value })} required />
          <Field label="Student join code (optional)" placeholder="e.g. DB202" value={f.joinCode} onChange={(e) => setF({ ...f, joinCode: e.target.value })} hint="Defaults to course code without dashes." />
          <label htmlFor="course-desc" className="md:col-span-2 text-sm font-semibold">
            Description
            <textarea id="course-desc" name="courseDescription" rows={2} maxLength={1000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })}
              className="mt-1 w-full rounded-md border border-spruce/30 bg-white px-3 py-2 font-normal" placeholder="Short summary shown on course cards…" />
          </label>
          <div className="md:col-span-2 space-y-2">
            <Err msg={formErr} />
            <div className="flex gap-2">
              <Btn busy={busy}>{editing ? 'Save course' : 'Create course'}</Btn>
              {editing && <Btn type="button" kind="outline" onClick={() => { setEditing(null); setF(blankCourse); setFormErr(''); }}>Cancel</Btn>}
            </div>
          </div>
        </form>
      </Panel>

      <Toast msg={toast} onClose={() => setToast('')} />
    </div>
  );
}

function AnalyticsTab() {
  const { data: d, err } = useLoad(() => api('/admin/analytics'));
  if (err) return <Err msg={err} />;
  if (!d) return <Loading />;
  const total = d.assignments.reduce((n, a) => n + a.targeted, 0);
  const conf = d.assignments.reduce((n, a) => n + a.confirmed, 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat value={d.totals.courses} label="Courses" />
        <Stat value={d.totals.students} label="Students" />
        <Stat value={d.totals.groups} label="Groups" />
        <Stat value={d.totals.assignments} label="Assignments" />
      </div>
      <Panel>
        <Ring value={conf} total={total} label={`${conf} of ${total} expected submissions (individual + group) are acknowledged`} />
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <h3 className="text-xl font-bold mb-4">Completion by course</h3>
          {d.courses.length
            ? <Bars rows={d.courses.map((c) => ({ key: c.id, label: `${c.code} · ${c.title}`, value: c.confirmed, total: c.targeted }))} />
            : <p className="text-sm text-moss">Create a course to see analytics here.</p>}
        </Panel>
        <Panel>
          <h3 className="text-xl font-bold mb-4">Completion by assignment</h3>
          {d.assignments.length
            ? <Bars rows={d.assignments.map((a) => ({ key: a.id, label: `${a.course_code}: ${a.title}`, value: a.confirmed, total: a.targeted }))} />
            : <p className="text-sm text-moss">Post an assignment to see completion here.</p>}
        </Panel>
      </div>
      <Panel>
        <h3 className="text-xl font-bold mb-4">Group performance</h3>
        {d.groups.length
          ? <Bars rows={d.groups.map((g) => ({ key: g.id, label: `${g.course_code} · ${g.name} (${g.members})`, value: g.done, total: g.due }))} />
          : <p className="text-sm text-moss">No student groups created yet.</p>}
      </Panel>
    </div>
  );
}

function AllStudentsTab() {
  const { data, err } = useLoad(() => api('/admin/students').then((d) => d.students));
  const [filter, setFilter] = useState('');
  if (err) return <Err msg={err} />;
  if (!data) return <Loading />;
  const f = filter.trim().toLowerCase();
  const rows = f ? data.filter((s) => [s.name, s.email, s.student_id, s.group_name].some((v) => v?.toLowerCase().includes(f))) : data;
  return (
    <div className="space-y-4">
      <div className="max-w-sm"><Field label="Search students" placeholder="Name, email, ID or group" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
      <Panel className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-moss"><th className="py-2 pr-3">Student</th><th className="pr-3">ID</th><th className="pr-3">Courses</th><th className="pr-3">Groups</th><th className="pr-3">Progress</th><th>Acknowledged by them</th></tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className="border-t border-spruce/10 align-top">
                <td className="py-2.5 pr-3"><div className="font-semibold">{s.name}</div><div className="text-xs text-moss">{s.email}</div></td>
                <td className="py-2.5 pr-3">{s.student_id || '—'}</td>
                <td className="py-2.5 pr-3 tabular-nums">{s.courses_count}</td>
                <td className="py-2.5 pr-3">{s.group_name || <Badge tone="citron">No group</Badge>}</td>
                <td className="py-2.5 pr-3 tabular-nums font-semibold">{s.done}/{s.due}</td>
                <td className="py-2.5 tabular-nums">{s.confirmed_by_me}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="text-sm text-moss mt-2">{data.length ? 'No students match that search.' : 'No students have registered yet.'}</p>}
      </Panel>
    </div>
  );
}

export default function Admin({ courseId, navigate }) {
  const [tab, setTab] = useState('Courses');
  if (courseId) return <ProfessorCourse courseId={courseId} navigate={navigate} />;

  return (
    <div className="space-y-6 animate-fade-up">
      <header>
        <h1 className="text-4xl font-bold">Professor dashboard</h1>
        <p className="text-sm text-moss mt-1">Manage your courses, post individual or group assignments, and filter submissions by status.</p>
      </header>
      <nav className="flex flex-wrap gap-2" aria-label="Dashboard sections">
        {['Courses', 'Analytics', 'Students'].map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${tab === t ? 'bg-spruce text-celadon' : 'border border-spruce/30 bg-paper hover:bg-spruce/10'}`}>
            {t}
          </button>
        ))}
      </nav>
      {tab === 'Courses' && <CoursesTab navigate={navigate} />}
      {tab === 'Analytics' && <AnalyticsTab />}
      {tab === 'Students' && <AllStudentsTab />}
    </div>
  );
}
