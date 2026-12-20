import { useState } from 'react';
import { api } from './api';
import { Btn, Err, Field, Strip } from './ui';

export default function Auth({ onDone }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', email: '', studentId: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      onDone(await api(`/auth/${mode}`, { method: 'POST', body: mode === 'login' ? { email: f.email, password: f.password } : f }));
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="min-h-screen md:grid md:grid-cols-[1.1fr_1fr]">
      <div className="bg-spruce text-celadon p-8 md:p-14 flex flex-col justify-between gap-16">
        <div className="font-display text-3xl font-bold">handin</div>
        <div>
          <h1 className="font-display text-4xl md:text-6xl font-bold leading-[1.02]">One confirmation covers the whole group.</h1>
          <p className="mt-5 max-w-md text-celadon/75">Upload to OneDrive, confirm here, and your professor sees exactly which groups are done.</p>
          <div className="mt-8 opacity-90"><Strip done={7} total={12} label="Sample progress" /></div>
        </div>
      </div>
      <form onSubmit={submit} className="p-8 md:p-14 flex flex-col justify-center gap-4 max-w-md w-full">
        <h2 className="font-display text-3xl font-bold">{mode === 'login' ? 'Sign in' : 'Create your account'}</h2>
        {mode === 'register' && <Field label="Full name" value={f.name} onChange={set('name')} required autoComplete="name" />}
        <Field label="Email" type="email" value={f.email} onChange={set('email')} required autoComplete="email" />
        {mode === 'register' && <Field label="Student ID (optional)" value={f.studentId} onChange={set('studentId')} />}
        <Field label="Password" type="password" value={f.password} onChange={set('password')} required minLength={mode === 'register' ? 10 : 1}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        {mode === 'register' && <p className="text-xs text-moss">At least 10 characters. Passwords are hashed and never stored in plain text.</p>}
        <Err msg={err} />
        <Btn disabled={busy}>{busy ? 'Please wait' : mode === 'login' ? 'Sign in' : 'Create account'}</Btn>
        <button type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }} className="text-sm underline underline-offset-4 text-left">
          {mode === 'login' ? 'New student? Create an account' : 'Already registered? Sign in'}
        </button>
      </form>
    </div>
  );
}
