import { useEffect, useState } from 'react';
import { api } from './api';
import { Btn, Err, Field, Panel, Strip, fmt } from './ui';

function GroupPanel({ group, reload }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const act = (path, body) => async (e) => {
    e.preventDefault(); setErr('');
    try { await api(path, { method: 'POST', body }); setV(''); reload(); } catch (x) { setErr(x.message); }
  };
  if (!group)
    return (
      <Panel>
        <h2 className="text-xl font-bold">Start your group</h2>
        <p className="text-sm text-moss mt-1">Create it first, then add teammates by email or student ID.</p>
        <form onSubmit={act('/groups', { name: v })} className="mt-4 space-y-3">
          <Field label="Group name" value={v} onChange={(e) => setV(e.target.value)} required minLength={2} />
          <Err msg={err} /><Btn>Create group</Btn>
        </form>
      </Panel>
    );
  return (
    <Panel>
      <h2 className="text-xl font-bold">{group.name}</h2>
      <ul className="mt-3 divide-y divide-spruce/10">
        {group.members.map((m) => (
          <li key={m.id} className="py-2 text-sm flex justify-between"><span>{m.name}</span><span className="text-moss">{m.student_id || ''}</span></li>
        ))}
      </ul>
      <form onSubmit={act(`/groups/${group.id}/members`, { identifier: v })} className="mt-4 space-y-3">
        <Field label="Add a teammate" placeholder="Email or student ID" value={v} onChange={(e) => setV(e.target.value)} required minLength={3} />
        <Err msg={err} /><Btn kind="outline">Add to group</Btn>
      </form>
    </Panel>
  );
}

function Confirm({ a, groupName, reload }) {
  const [step, setStep] = useState(0);
  const [err, setErr] = useState('');
  const go = async () => {
    setErr('');
    try {
      const { token } = await api(`/assignments/${a.id}/confirm/start`, { method: 'POST' });
      await api(`/assignments/${a.id}/confirm`, { method: 'POST', body: { token } });
      reload();
    } catch (x) { setErr(x.message); setStep(0); }
  };
  if (step === 0) return <><Btn onClick={() => setStep(1)}>Mark as submitted</Btn><Err msg={err} /></>;
  if (step === 1)
    return (
      <div className="space-y-2">
        <p className="text-sm font-semibold">Did your group upload its work to OneDrive?</p>
        <div className="flex gap-2"><Btn onClick={() => setStep(2)}>Yes, I have submitted</Btn><Btn kind="outline" onClick={() => setStep(0)}>Not yet</Btn></div>
      </div>
    );
  return (
    <div className="space-y-2">
      <p className="text-sm">This tells your professor that <b>{groupName}</b> has submitted. It can't be undone.</p>
      <div className="flex gap-2"><Btn kind="rose" onClick={go}>Confirm submission</Btn><Btn kind="outline" onClick={() => setStep(1)}>Go back</Btn></div>
    </div>
  );
}

export default function Student() {
  const [group, setGroup] = useState(undefined);
  const [items, setItems] = useState([]);
  const [err, setErr] = useState('');
  const load = () =>
    Promise.all([api('/groups/mine'), api('/assignments')]).then(([g, a]) => { setGroup(g.group); setItems(a.assignments); }).catch((x) => setErr(x.message));
  useEffect(() => { load(); }, []);
  if (group === undefined) return <Err msg={err} />;
  const done = items.filter((a) => a.confirmed_at).length;
  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-4xl font-bold">Your assignments</h1>
        <div className="mt-4 flex items-center gap-4">
          <Strip done={done} total={items.length} label={`${done} of ${items.length} confirmed`} />
          <span className="text-sm font-semibold">{done} of {items.length} confirmed</span>
        </div>
      </header>
      <Err msg={err} />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr] items-start">
        <GroupPanel group={group} reload={load} />
        <div className="space-y-4">
          {items.length === 0 && <Panel><p>No assignments yet. Your professor's posts will show up here.</p></Panel>}
          {items.map((a) => {
            const late = !a.confirmed_at && new Date(a.due_date) < new Date();
            return (
              <Panel key={a.id}>
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="text-xl font-bold">{a.title}</h3>
                  {a.confirmed_at ? <span className="rounded-full bg-rose text-white text-xs font-semibold px-3 py-1">Confirmed</span>
                    : late ? <span className="rounded-full bg-citron text-spruce text-xs font-semibold px-3 py-1">Past due</span> : null}
                </div>
                <p className="text-sm text-moss mt-1">Due {fmt(a.due_date)}</p>
                {a.description && <p className="mt-3 text-sm whitespace-pre-line">{a.description}</p>}
                <div className="mt-4 flex flex-wrap items-center gap-4">
                  <a href={a.onedrive_link} target="_blank" rel="noopener noreferrer nofollow" className="text-sm font-semibold underline underline-offset-4">Open OneDrive folder</a>
                  {a.confirmed_at ? <span className="text-sm">Confirmed by {a.confirmed_by} on {fmt(a.confirmed_at)}</span>
                    : group ? <Confirm a={a} groupName={group.name} reload={load} /> : <span className="text-sm text-moss">Create a group to confirm</span>}
                </div>
              </Panel>
            );
          })}
        </div>
      </div>
    </div>
  );
}
