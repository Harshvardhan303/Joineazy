import { useEffect, useState } from 'react';
import { api } from './api';
import { Btn, Err, Field, Loading, Panel, Strip, fmt } from './ui';

function GroupPanel({ group, me, reload }) {
  const [v, setV] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    setErr(''); setBusy(true);
    try { await fn(); setV(''); await reload(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const submit = (path, body) => (e) => { e.preventDefault(); run(() => api(path, { method: 'POST', body })); };
  const remove = (m) => {
    const self = m.id === me.id;
    const msg = self ? (group.members.length === 1 ? 'Leave and delete this group?' : 'Leave this group?') : `Remove ${m.name} from the group?`;
    if (confirm(msg)) run(() => api(`/groups/${group.id}/members/${m.id}`, { method: 'DELETE' }));
  };
  if (!group)
    return (
      <Panel>
        <h2 className="text-xl font-bold">Start your group</h2>
        <p className="text-sm text-moss mt-1">Create it first, then add teammates by email or student ID. Already invited? Refresh once a teammate adds you.</p>
        <form onSubmit={submit('/groups', { name: v })} className="mt-4 space-y-3">
          <Field label="Group name" value={v} onChange={(e) => setV(e.target.value)} required minLength={2} maxLength={40} />
          <Err msg={err} /><Btn disabled={busy}>Create group</Btn>
        </form>
      </Panel>
    );
  return (
    <Panel>
      <h2 className="text-xl font-bold">{group.name}</h2>
      <p className="text-xs text-moss">{group.members.length} member{group.members.length === 1 ? '' : 's'}</p>
      <ul className="mt-3 divide-y divide-spruce/10">
        {group.members.map((m) => (
          <li key={m.id} className="py-2 text-sm flex items-center justify-between gap-2">
            <span>{m.name}{m.is_leader && <span className="ml-2 text-[10px] uppercase tracking-wide text-moss">creator</span>}{m.id === me.id && <span className="ml-2 text-[10px] uppercase tracking-wide text-moss">you</span>}</span>
            <span className="flex items-center gap-3">
              <span className="text-moss">{m.student_id || ''}</span>
              {(m.id === me.id || (group.isLeader && !m.is_leader)) && (
                <button type="button" disabled={busy} onClick={() => remove(m)} className="text-xs underline underline-offset-2 text-rose disabled:opacity-50">
                  {m.id === me.id ? 'Leave' : 'Remove'}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <form onSubmit={submit(`/groups/${group.id}/members`, { identifier: v })} className="mt-4 space-y-3">
        <Field label="Add a teammate" placeholder="Email or student ID" value={v} onChange={(e) => setV(e.target.value)} required minLength={3} />
        <Err msg={err} /><Btn kind="outline" disabled={busy}>Add to group</Btn>
      </form>
    </Panel>
  );
}

// Two-step confirmation, enforced on the server:
// step 1 "Yes, I have submitted" asks the API for a 2-minute confirmation token,
// step 2 "Confirm submission" spends that token. Neither request alone records anything.
function Confirm({ a, groupName, reload }) {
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
  });
  if (step === 0) return <div className="space-y-1"><Btn onClick={() => setStep(1)}>Mark as submitted</Btn><Err msg={err} /></div>;
  if (step === 1)
    return (
      <div className="space-y-2">
        <p className="text-sm font-semibold">Did your group upload its work to OneDrive?</p>
        <div className="flex flex-wrap gap-2"><Btn disabled={busy} onClick={start}>Yes, I have submitted</Btn><Btn kind="outline" onClick={() => setStep(0)}>Not yet</Btn></div>
      </div>
    );
  return (
    <div className="space-y-2">
      <p className="text-sm">This tells your professor that <b>{groupName}</b> has submitted. It can't be undone.</p>
      <div className="flex flex-wrap gap-2"><Btn kind="rose" disabled={busy} onClick={finish}>{busy ? 'Confirming…' : 'Confirm submission'}</Btn><Btn kind="outline" onClick={() => { setStep(1); setTok(null); }}>Go back</Btn></div>
    </div>
  );
}

export default function Student({ me }) {
  const [group, setGroup] = useState(undefined);
  const [items, setItems] = useState([]);
  const [err, setErr] = useState('');
  const load = () =>
    Promise.all([api('/groups/mine'), api('/assignments')])
      .then(([g, a]) => { setGroup(g.group); setItems(a.assignments); setErr(''); })
      .catch((x) => setErr(x.message));
  useEffect(() => { load(); }, []);
  if (group === undefined) return err ? <Err msg={err} /> : <Loading />;
  const done = items.filter((a) => a.confirmed_at).length;
  const late = items.filter((a) => !a.confirmed_at && new Date(a.due_date) < new Date()).length;
  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-4xl font-bold">Your assignments</h1>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Strip done={done} total={items.length} label={`${done} of ${items.length} confirmed`} />
          <span className="text-sm font-semibold">{done} of {items.length} confirmed{late ? ` · ${late} past due` : ''}</span>
        </div>
      </header>
      <Err msg={err} />
      <div className="grid gap-6 lg:grid-cols-[320px_1fr] items-start">
        <GroupPanel group={group} me={me} reload={load} />
        <div className="space-y-4">
          {items.length === 0 && <Panel><p>No assignments yet. Your professor's posts will show up here.</p></Panel>}
          {items.map((a) => {
            const overdue = !a.confirmed_at && new Date(a.due_date) < new Date();
            return (
              <Panel key={a.id}>
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="text-xl font-bold">{a.title}</h3>
                  {a.confirmed_at ? <span className="rounded-full bg-rose text-white text-xs font-semibold px-3 py-1 self-start">Confirmed</span>
                    : overdue ? <span className="rounded-full bg-citron text-spruce text-xs font-semibold px-3 py-1 self-start">Past due</span>
                    : <span className="rounded-full border border-spruce/30 text-xs font-semibold px-3 py-1 self-start">Pending</span>}
                </div>
                <p className="text-sm text-moss mt-1">Due {fmt(a.due_date)}</p>
                {a.description && <p className="mt-3 text-sm whitespace-pre-line">{a.description}</p>}
                <div className="mt-4 flex flex-wrap items-center gap-4">
                  <a href={a.onedrive_link} target="_blank" rel="noopener noreferrer nofollow" className="text-sm font-semibold underline underline-offset-4">Open OneDrive folder ↗</a>
                  {a.confirmed_at ? <span className="text-sm">Confirmed by {a.confirmed_by || 'a former member'} on {fmt(a.confirmed_at)}</span>
                    : group ? <Confirm a={a} groupName={group.name} reload={load} /> : <span className="text-sm text-moss">Create or join a group to confirm</span>}
                </div>
              </Panel>
            );
          })}
        </div>
      </div>
    </div>
  );
}
