import { useEffect, useState } from 'react';
import { api, hasToken, onSessionExpired, setToken } from './api';
import Auth from './Auth';
import Student from './Student';
import Admin from './Admin';
import { Btn, Panel } from './ui';

function NotFound({ onHome }) {
  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <Panel className="max-w-md w-full space-y-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-rose">404</p>
        <h1 className="text-3xl font-bold">Page not found</h1>
        <p className="text-sm text-moss">The page you opened does not exist in Handin.</p>
        <Btn onClick={onHome}>Back to Handin</Btn>
      </Panel>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!hasToken());
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const sync = () => setPath(window.location.pathname);
    window.addEventListener('popstate', sync);
    onSessionExpired(() => setUser(null)); // any 401 mid-session drops back to sign-in
    if (hasToken()) api('/auth/me').then((d) => setUser(d.user)).catch(() => setToken(null)).finally(() => setReady(true));
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const isRoot = path === '/' || path === '';
  useEffect(() => {
    if (!isRoot) document.title = '404 — Handin';
    else if (user) document.title = `Handin — ${user.role === 'admin' ? 'Professor workspace' : 'Student workspace'}`;
    else document.title = 'Handin — Student, Group & Assignment Management';
  }, [isRoot, user]);

  const goHome = () => { window.history.pushState({}, '', '/'); setPath('/'); };
  const signIn = (d) => { setToken(d.token); setUser(d.user); };
  const signOut = () => { setToken(null); setUser(null); };

  if (!isRoot) return <NotFound onHome={goHome} />;
  if (!ready) return null;
  if (!user) return <Auth onDone={signIn} />;
  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-spruce text-celadon md:w-60 md:min-h-screen p-5 flex md:flex-col justify-between gap-6">
        <div>
          <div className="font-display text-3xl font-bold">handin</div>
          <p className="mt-1 text-sm text-celadon/60">{user.role === 'admin' ? 'Professor workspace' : 'Student workspace'}</p>
        </div>
        <div className="text-sm text-right md:text-left">
          <div className="font-semibold">{user.name}</div>
          <button onClick={signOut} className="underline underline-offset-4 text-celadon/70 hover:text-white">Sign out</button>
        </div>
      </aside>
      <main className="flex-1 p-5 md:p-10 max-w-5xl">{user.role === 'admin' ? <Admin /> : <Student me={user} />}</main>
    </div>
  );
}
