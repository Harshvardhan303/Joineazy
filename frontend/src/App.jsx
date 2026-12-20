import { useEffect, useState } from 'react';
import { api, hasToken, onSessionExpired, setToken } from './api';
import Auth from './Auth';
import Student from './Student';
import Admin from './Admin';

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!hasToken());
  useEffect(() => {
    onSessionExpired(() => setUser(null)); // any 401 mid-session drops back to sign-in
    if (hasToken()) api('/auth/me').then((d) => setUser(d.user)).catch(() => setToken(null)).finally(() => setReady(true));
  }, []);
  const signIn = (d) => { setToken(d.token); setUser(d.user); };
  const signOut = () => { setToken(null); setUser(null); };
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
