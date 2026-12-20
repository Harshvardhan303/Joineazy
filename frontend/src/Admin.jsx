import { useEffect, useState } from 'react';
import { api } from './api';
import { Btn, Err, Field, Panel, Strip, fmt } from './ui';

const toLocal = (d) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };
const blank = { title: '', description: '', due: '', link: '', audience: 'all', groupIds: [] };

function Overview() {
  const [d, setD] = useState(null);
  useEffect(() => { api('/admin/analytics').then(setD); }, []);
  if (!d) return null;
  const total = d.assignments.reduce((n, a) => n + a.targeted, 0), conf = d.assignments.reduce((n, a) => n + a.confirmed, 0);
  return (
    <div className="space-y-6">
      <p className="text-lg"><b>{d.totals.students}</b> students in <b>{d.totals.groups}</b> groups. <b>{conf}</b> of <b>{total}</b> expected confirmations are in{total ? ` (${Math.round((conf / total) * 100)}%)` : ''}.</p>
      <Panel>
        <h3 className="text-xl font-bold mb-4">Completion by assignment</h3>
        <div className="space-y-4">
          {d.assignments.map((a) => (
            <div key={a.id}><div className="flex justify-between text-sm font-semibold"><span>{a.title}</span><span>{a.confirmed}/{a.targeted} groups</span></div>
              <div className="mt-1"><Strip done={a.confirmed} total={a.targeted} /></div></div>
          ))}
          {!d.assignments.length && <p className="text-sm text-moss">Post an assignment to see completion here.</p>}
        </div>
      </Panel>
      <Panel>
        <h3 className="text-xl font-bold mb-3">Group performance</h3>
        <table className="w-full text-sm"><thead><tr className="text-left text-moss"><th className="py-1">Group</th><th>Members</th><th>Confirmed</th></tr></thead>
          <tbody>{d.groups.map((g) => (<tr key={g.id} className="border-t border-spruce/10"><td className="py-2 font-semibold">{g.name}</td><td>{g.members}</td><td>{g.done}/{g.due}</td></tr>))}</tbody></table>
      </Panel>
    </div>
  );
}

function Assignments() {
  const [list, setList] = useState([]), [groups, setGroups] = useState([]);
  const [f, setF] = useState(blank), [editing, setEditing] = useState(null), [err, setErr] = useState('');
  const load = () => Promise.all([api('/assignments'), api('/admin/groups')]).then(([a, g]) => { setList(a.assignments); setGroups(g.groups); });
  useEffect(() => { load(); }, []);
  const save = async (e) => {
    e.preventDefault(); setErr('');
    try {
      await api(editing ? `/assignments/${editing}` : '/assignments', { method: editing ? 'PUT' : 'POST',
        body: { title: f.title, description: f.description, dueDate: new Date(f.due).toISOString(), onedriveLink: f.link, audience: f.audience, groupIds: f.groupIds } });
      setF(blank); setEditing(null); load();
    } catch (x) { setErr(x.message); }
  };
  const edit = (a) => { setEditing(a.id); setF({ title: a.title, description: a.description, due: toLocal(a.due_date), link: a.onedrive_link, audience: a.audience, groupIds: a.group_ids }); window.scrollTo(0, 0); };
  const toggle = (id) => setF({ ...f, groupIds: f.groupIds.includes(id) ? f.groupIds.filter((x) => x !== id) : [...f.groupIds, id] });
  return (
    <div className="space-y-6">
      <Panel>
        <h3 className="text-xl font-bold">{editing ? 'Edit assignment' : 'New assignment'}</h3>
        <form onSubmit={save} className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
          <Field label="Due date" type="datetime-local" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} required />
          <div className="md:col-span-2"><Field label="OneDrive link" type="url" placeholder="https://1drv.ms/..." value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} required /></div>
          <label className="md:col-span-2 text-sm font-semibold">Description
            <textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="mt-1 w-full rounded-md border border-spruce/30 bg-white px-3 py-2 font-normal" /></label>
          <fieldset className="md:col-span-2 text-sm">
            <legend className="font-semibold">Assign to</legend>
            <label className="mr-5"><input type="radio" checked={f.audience === 'all'} onChange={() => setF({ ...f, audience: 'all' })} /> All students</label>
            <label><input type="radio" checked={f.audience === 'selected'} onChange={() => setF({ ...f, audience: 'selected' })} /> Specific groups</label>
            {f.audience === 'selected' && <div className="mt-2 flex flex-wrap gap-2">{groups.map((g) => (
              <label key={g.id} className={`rounded-full border px-3 py-1 cursor-pointer ${f.groupIds.includes(g.id) ? 'bg-spruce text-celadon' : 'border-spruce/30'}`}>
                <input type="checkbox" className="sr-only" checked={f.groupIds.includes(g.id)} onChange={() => toggle(g.id)} />{g.name}</label>))}</div>}
          </fieldset>
          <div className="md:col-span-2 space-y-2"><Err msg={err} /><div className="flex gap-2"><Btn>{editing ? 'Save changes' : 'Post assignment'}</Btn>
            {editing && <Btn type="button" kind="outline" onClick={() => { setEditing(null); setF(blank); }}>Cancel</Btn>}</div></div>
        </form>
      </Panel>
      {list.map((a) => (
        <Panel key={a.id}><div className="flex flex-wrap justify-between gap-2 items-start">
          <div><h3 className="text-lg font-bold">{a.title}</h3><p className="text-sm text-moss">Due {fmt(a.due_date)} · {a.audience === 'all' ? 'All groups' : `${a.targeted} groups`}</p></div>
          <div className="flex gap-2"><Btn kind="outline" onClick={() => edit(a)}>Edit</Btn>
            <Btn kind="outline" onClick={async () => { if (confirm('Delete this assignment and its confirmations?')) { await api(`/assignments/${a.id}`, { method: 'DELETE' }); load(); } }}>Delete</Btn></div></div></Panel>))}
    </div>
  );
}

function Tracking() {
  const [list, setList] = useState([]), [sel, setSel] = useState(''), [rows, setRows] = useState([]);
  useEffect(() => { api('/assignments').then((d) => { setList(d.assignments); if (d.assignments[0]) setSel(d.assignments[0].id); }); }, []);
  useEffect(() => { if (sel) api(`/admin/assignments/${sel}/status`).then((d) => setRows(d.groups)); }, [sel]);
  return (
    <div className="space-y-4">
      <select value={sel} onChange={(e) => setSel(e.target.value)} className="rounded-md border border-spruce/30 bg-white px-3 py-2 font-semibold" aria-label="Assignment">
        {list.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}</select>
      {rows.map((g) => (
        <Panel key={g.id}><div className="flex flex-wrap justify-between gap-2">
          <h3 className="text-lg font-bold">{g.name}</h3>
          {g.confirmed_at ? <span className="text-sm">Confirmed by <b>{g.confirmed_by}</b>, {fmt(g.confirmed_at)}</span> : <span className="rounded-full bg-citron text-xs font-semibold px-3 py-1 self-start">Waiting</span>}</div>
          <ul className="mt-2 text-sm text-moss">{g.members.map((m) => <li key={m.email}>{m.name} · {m.studentId || m.email}</li>)}</ul></Panel>))}
      {!!sel && !rows.length && <p className="text-sm text-moss">No groups are assigned to this yet.</p>}
    </div>
  );
}

export default function Admin() {
  const [tab, setTab] = useState('Overview');
  const View = { Overview, Assignments, Tracking }[tab];
  return (
    <div className="space-y-6">
      <h1 className="text-4xl font-bold">{tab}</h1>
      <nav className="flex gap-2" aria-label="Sections">{Object.keys({ Overview, Assignments, Tracking }).map((t) => (
        <button key={t} onClick={() => setTab(t)} aria-current={tab === t} className={`rounded-full px-4 py-1.5 text-sm font-semibold ${tab === t ? 'bg-spruce text-celadon' : 'border border-spruce/30'}`}>{t}</button>))}</nav>
      <View />
    </div>
  );
}
