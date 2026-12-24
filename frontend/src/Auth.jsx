import { useState } from 'react';
import { api } from './api';
import { Btn, CheckIcon, Err, Field, Strip } from './ui';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ID_RE = /^[A-Za-z0-9-]{3,20}$/;

export default function Auth({ onDone }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', email: '', studentId: '', password: '' });
  const [touched, setTouched] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); if (err) setErr(''); };
  const touch = (k) => () => setTouched((t) => ({ ...t, [k]: true }));

  const nameErr = mode === 'register' && touched.name && f.name.trim().length < 2 ? 'Enter at least 2 characters' : '';
  const emailErr = touched.email && !EMAIL_RE.test(f.email.trim()) ? 'Enter a valid email address' : '';
  const idErr = mode === 'register' && touched.studentId && f.studentId.trim() && !ID_RE.test(f.studentId.trim())
    ? '3–20 letters, numbers, or dashes' : '';
  const pwLenOk = f.password.length >= 10 && f.password.length <= 72;
  const pwMixOk = /[A-Za-z]/.test(f.password) && /[0-9]/.test(f.password);
  const pwErr = mode === 'register' && touched.password && !pwLenOk ? 'Use 10–72 characters' : '';

  const canSubmit = mode === 'login'
    ? EMAIL_RE.test(f.email.trim()) && f.password.length > 0
    : f.name.trim().length >= 2 && EMAIL_RE.test(f.email.trim()) && pwLenOk && (!f.studentId.trim() || ID_RE.test(f.studentId.trim()));

  const submit = async (e) => {
    e.preventDefault();
    setTouched({ name: true, email: true, studentId: true, password: true });
    if (!canSubmit) return;
    setErr(''); setBusy(true);
    try {
      const payload = mode === 'login' ? { email: f.email.trim(), password: f.password } : f;
      onDone(await api(`/auth/${mode}`, { method: 'POST', body: payload }));
    } catch (x) {
      setErr(x.message);
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next) => { setMode(next); setErr(''); setTouched({}); };

  return (
    <div className="min-h-screen md:grid md:grid-cols-[1.1fr_1fr]">
      <div className="bg-spruce text-celadon p-8 md:p-14 flex flex-col justify-between gap-12">
        <div className="flex items-center justify-between">
          <div className="font-display text-3xl font-bold">handin</div>
          <span className="rounded-full border border-celadon/25 px-3 py-1 text-xs font-semibold text-celadon/80">Joineazy Portal</span>
        </div>
        <div className="animate-fade-up">
          <h1 className="font-display text-4xl md:text-6xl font-bold leading-[1.03]">Courses, groups, and clear hand-ins.</h1>
          <p className="mt-5 max-w-md text-celadon/75">
            Track individual and group assignments across every course. Upload work to OneDrive, confirm in two steps, and keep everyone in sync.
          </p>
          <div className="mt-8 opacity-90"><Strip done={8} total={12} label="Sample progress" /></div>
        </div>
        <div className="text-xs text-celadon/55">Role-based access · Students &amp; Professors</div>
      </div>

      <div className="p-8 md:p-14 flex items-center justify-center">
        <form onSubmit={submit} noValidate className="w-full max-w-md space-y-4 animate-fade-up">
          <div className="inline-flex rounded-full border border-spruce/20 bg-paper p-1" role="tablist" aria-label="Authentication mode">
            <button type="button" role="tab" aria-selected={mode === 'login'} onClick={() => switchMode('login')}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${mode === 'login' ? 'bg-spruce text-celadon' : 'text-spruce/75 hover:text-spruce'}`}>
              Sign in
            </button>
            <button type="button" role="tab" aria-selected={mode === 'register'} onClick={() => switchMode('register')}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${mode === 'register' ? 'bg-spruce text-celadon' : 'text-spruce/75 hover:text-spruce'}`}>
              Create account
            </button>
          </div>

          <div>
            <h2 className="font-display text-3xl font-bold">{mode === 'login' ? 'Welcome back' : 'Student registration'}</h2>
            <p className="text-sm text-moss mt-1">
              {mode === 'login' ? 'Sign in as a student or professor — we’ll route you to your workspace.' : 'Create your student account to enroll in courses and join groups.'}
            </p>
          </div>

          {mode === 'register' && (
            <Field label="Full name" value={f.name} onChange={set('name')} onBlur={touch('name')} error={nameErr} required autoComplete="name" placeholder="Asha Rao" />
          )}
          <Field label="Email" type="email" value={f.email} onChange={set('email')} onBlur={touch('email')} error={emailErr} required autoComplete="email" placeholder="you@university.edu" />
          {mode === 'register' && (
            <Field label="Student ID (optional)" value={f.studentId} onChange={set('studentId')} onBlur={touch('studentId')} error={idErr} placeholder="e.g. CS-2026-01" hint="3–20 letters, numbers or dashes so teammates can add you easily." />
          )}
          <Field
            label="Password"
            type="password"
            value={f.password}
            onChange={set('password')}
            onBlur={touch('password')}
            error={pwErr}
            required
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />

          {mode === 'register' && (
            <div className="rounded-lg bg-paper border border-spruce/15 px-3 py-2.5 text-xs space-y-1">
              <div className={`flex items-center gap-1.5 ${pwLenOk ? 'text-spruce font-semibold' : 'text-moss'}`}>
                <span className={`inline-flex h-4 w-4 items-center justify-center rounded-full ${pwLenOk ? 'bg-rose text-white' : 'bg-spruce/15'}`}>
                  {pwLenOk && <CheckIcon className="h-3 w-3" />}
                </span>
                At least 10 characters (not a common password)
              </div>
              <div className={`flex items-center gap-1.5 ${pwMixOk ? 'text-spruce font-semibold' : 'text-moss'}`}>
                <span className={`inline-flex h-4 w-4 items-center justify-center rounded-full ${pwMixOk ? 'bg-moss text-white' : 'bg-spruce/15'}`}>
                  {pwMixOk && <CheckIcon className="h-3 w-3" />}
                </span>
                Recommended: mix letters and numbers
              </div>
            </div>
          )}

          <Err msg={err} />

          <Btn busy={busy} className="w-full py-2.5">
            {busy ? (mode === 'login' ? 'Signing in…' : 'Creating account…') : mode === 'login' ? 'Sign in' : 'Create account'}
          </Btn>

          <button type="button" onClick={() => switchMode(mode === 'login' ? 'register' : 'login')} className="text-sm underline underline-offset-4 text-left text-moss hover:text-spruce">
            {mode === 'login' ? 'New student? Create an account' : 'Already registered? Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
