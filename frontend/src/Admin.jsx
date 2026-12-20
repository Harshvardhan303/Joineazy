import { useEffect, useState } from 'react';
import { api } from './api';
import { Bars, Btn, Err, Field, Loading, Panel, Ring, Stat, Strip, fmt } from './ui';

const toLocal = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const blank = { title: '', description: '', due: '', link: '', audience: 'all', groupIds: [] };

// Small hook so every tab handles loading and errors the same way.
function useLoad(fn, deps = []) {
  const [data, setData] = useState(null), [err, setErr] = useState('');
  const reload = () => fn().then((d) => { setData(d); setErr(''); }).catch((x) => setErr(x.message));
  useEffect(() => { reload(); }, deps);
  return { data, err, reload };
}

function Overview() {
  const { data: d, err } = useLoad(() => api('/admin/analytics'));
  if (err) return <Err msg={err} />;
  if (!d) return <Loading />;
  const total = d.assignments.reduce((n, a) => n + a.targeted, 0), conf = d.assignments.reduce((n, a) => n + a.confirmed, 0);
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat value={d.totals.students} label="Students" />
        <Stat value={d.totals.groups} label="Groups" />
        <Stat value={d.totals.assignments} label="Assignments" />
        <Stat value={d.totals.ungrouped} label="Without a group" />
      </div>
      <Panel>
        <Ring value={conf} total={total} label={`${conf} of ${total} expected group confirmations are in`} />
      </Panel>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel>
          <h3 className="text-xl font-bold mb-4">Completion by assignment</h3>
          {d.assignments.length
            ? <Bars rows={d.assignments.map((a) => ({ key: a.id, label: a.title, value: a.confirmed, total: a.targeted }))} />
            : <p className="text-sm text-moss">Post an assignment to see completion here.</p>}
        </Panel>
        <Panel>
          <h3 className="text-xl font-bold mb-4">Group performance</h3>
          {d.groups.length
            ? <Bars rows={d.groups.map((g) => ({ key: g.id, label: `${g.name} (${g.members})`, value: g.done, total: g.due }))} />
            : <p className="text-sm text-moss">No groups yet. Students create them after signing up.</p>}
        </Panel>
      </div>
    </div>
  );
}

function Assignments() {
  const { data, err: loadErr, reload } = useLoad(() => Promise.all([api('/assignments'), api('/admin/groups')]));
  const [f, setF] = useState(blank), [editing, setEditing] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  if (loadErr) return <Err msg={loadErr} />;
  if (!data) return <Loading />;
  const [{ assignments: list }, { groups }] = data;
  const save = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      await api(editing ? `/assignments/${editing}` : '/assignments', { method: editing ? 'PUT' : 'POST',
        body: { title: f.title, description: f.description, dueDate: new Date(f.due).toISOString(), onedriveLink: f.link, audience: f.audience, groupIds: f.audience === 'selected' ? f.groupIds : [] } });
      setF(blank); setEditing(null); await reload();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const remove = async (a) => {
    if (!confirm(`Delete "${a.title}" and all of its confirmations?`)) return;
    try { await api(`/assignments/${a.id}`, { method: 'DELETE' }); if (editing === a.id) { setEditing(null); setF(blank); } await reload(); }
    catch (x) { setErr(x.message); }
  };
  const edit = (a) => { setErr(''); setEditing(a.id); setF({ title: a.title, description: a.description, due: toLocal(a.due_date), link: a.onedrive_link, audience: a.audience, groupIds: a.group_ids }); window.scrollTo(0, 0); };
  const toggle = (id) => setF({ ...f, groupIds: f.groupIds.includes(id) ? f.groupIds.filter((x) => x !== id) : [...f.groupIds, id] });
  return (
    <div className="space-y-6">
      <Panel>
        <h3 className="text-xl font-bold">{editing ? 'Edit assignment' : 'New assignment'}</h3>
        <form onSubmit={save} className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} maxLength={120} />
          <Field label="Due date" type="datetime-local" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} required />
          <div className="md:col-span-2"><Field label="OneDrive link" type="url" placeholder="https://1drv.ms/..." value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} required /></div>
          <label className="md:col-span-2 text-sm font-semibold">Description
            <textarea rows={3} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="mt-1 w-full rounded-md border border-spruce/30 bg-white px-3 py-2 font-normal" /></label>
          <fieldset className="md:col-span-2 text-sm">
            <legend className="font-semibold">Assign to</legend>
            <label className="mr-5"><input type="radio" name="audience" checked={f.audience === 'all'} onChange={() => setF({ ...f, audience: 'all' })} /> All students</label>
            <label><input type="radio" name="audience" checked={f.audience === 'selected'} onChange={() => setF({ ...f, audience: 'selected' })} /> Specific groups</label>
            {f.audience === 'selected' && <div className="mt-2 flex flex-wrap gap-2">{groups.map((g) => (
              <label key={g.id} className={`rounded-full border px-3 py-1 cursor-pointer ${f.groupIds.includes(g.id) ? 'bg-spruce text-celadon' : 'border-spruce/30'}`}>
                <input type="checkbox" className="sr-only" checked={f.groupIds.includes(g.id)} onChange={() => toggle(g.id)} />{g.name}</label>))}
              {!groups.length && <span className="text-moss">No groups exist yet.</span>}</div>}
          </fieldset>
          <div className="md:col-span-2 space-y-2"><Err msg={err} /><div className="flex gap-2"><Btn disabled={busy}>{editing ? 'Save changes' : 'Post assignment'}</Btn>
            {editing && <Btn type="button" kind="outline" onClick={() => { setEditing(null); setF(blank); setErr(''); }}>Cancel</Btn>}</div></div>
        </form>
      </Panel>
      {!list.length && <p className="text-sm text-moss">No assignments yet.</p>}
      {list.map((a) => (
        <Panel key={a.id}><div className="flex flex-wrap justify-between gap-3 items-start">
          <div className="space-y-2">
            <h3 className="text-lg font-bold">{a.title}</h3>
            <p className="text-sm text-moss">Due {fmt(a.due_date)} · {a.audience === 'all' ? 'All groups' : `${a.targeted} selected group${a.targeted === 1 ? '' : 's'}`} · {a.confirmed}/{a.targeted} confirmed</p>
            <Strip done={a.confirmed} total={a.targeted} />
          </div>
          <div className="flex gap-2"><Btn kind="outline" onClick={() => edit(a)}>Edit</Btn><Btn kind="outline" onClick={() => remove(a)}>Delete</Btn></div></div></Panel>))}
    </div>
  );
}

// Group-wise view for one assignment: who has confirmed, who confirmed it and when, and each group's members.
function Tracking() {
  const { data: list, err } = useLoad(() => api('/assignments').then((d) => d.assignments));
  const [sel, setSel] = useState(''), [rows, setRows] = useState(null), [rowErr, setRowErr] = useState('');
  useEffect(() => { if (list?.[0] && !sel) setSel(list[0].id); }, [list]);
  useEffect(() => {
    if (!sel) return;
    setRows(null);
    api(`/admin/assignments/${sel}/status`).then((d) => { setRows(d.groups); setRowErr(''); }).catch((x) => setRowErr(x.message));
  }, [sel]);
  if (err) return <Err msg={err} />;
  if (!list) return <Loading />;
  if (!list.length) return <p className="text-sm text-moss">Post an assignment to start tracking.</p>;
  const done = rows?.filter((g) => g.confirmed_at).length ?? 0;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <select value={sel} onChange={(e) => setSel(e.target.value)} className="rounded-md border border-spruce/30 bg-white px-3 py-2 font-semibold" aria-label="Assignment">
          {list.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select>
        {rows && <span className="text-sm font-semibold">{done} of {rows.length} groups confirmed</span>}
      </div>
      <Err msg={rowErr} />
      {!rows && !rowErr && <Loading />}
      {rows?.map((g) => (
        <Panel key={g.id}><div className="flex flex-wrap justify-between gap-2">
          <h3 className="text-lg font-bold">{g.name}</h3>
          {g.confirmed_at ? <span className="text-sm">Confirmed by <b>{g.confirmed_by || 'a deleted user'}</b>, {fmt(g.confirmed_at)}</span> : <span className="rounded-full bg-citron text-xs font-semibold px-3 py-1 self-start">Waiting</span>}</div>
          <ul className="mt-2 text-sm text-moss">{g.members.map((m) => <li key={m.id}>{m.name} · {m.studentId ? `${m.studentId} · ` : ''}{m.email}</li>)}</ul></Panel>))}
      {rows && !rows.length && <p className="text-sm text-moss">No groups are assigned to this yet.</p>}
    </div>
  );
}

// Student-wise view: every student, their group and their group's completion.
function Students() {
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
          <thead><tr className="text-left text-moss"><th className="py-2 pr-3">Student</th><th className="pr-3">ID</th><th className="pr-3">Group</th><th className="pr-3">Group progress</th><th>Confirmed by them</th></tr></thead>
          <tbody>{rows.map((s) => (
            <tr key={s.id} className="border-t border-spruce/10 align-top">
              <td className="py-2 pr-3"><div className="font-semibold">{s.name}</div><div className="text-xs text-moss">{s.email}</div></td>
              <td className="py-2 pr-3">{s.student_id || '—'}</td>
              <td className="py-2 pr-3">{s.group_name || <span className="rounded-full bg-citron text-xs font-semibold px-2 py-0.5">No group</span>}</td>
              <td className="py-2 pr-3">{s.group_id ? <span className="tabular-nums">{s.done}/{s.due}</span> : '—'}</td>
              <td className="py-2 tabular-nums">{s.confirmed_by_me}</td>
            </tr>))}</tbody>
        </table>
        {!rows.length && <p className="text-sm text-moss mt-2">{data.length ? 'No students match that search.' : 'No students have registered yet.'}</p>}
      </Panel>
    </div>
  );
}

const TABS = { Overview, Assignments, Tracking, Students };
export default function Admin() {
  const [tab, setTab] = useState('Overview');
  const View = TABS[tab];
  return (
    <div className="space-y-6">
      <h1 className="text-4xl font-bold">{tab}</h1>
      <nav className="flex flex-wrap gap-2" aria-label="Sections">{Object.keys(TABS).map((t) => (
        <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === t ? 'bg-spruce text-celadon' : 'border border-spruce/30'}`}>{t}</button>))}</nav>
      <View />
    </div>
  );
}
