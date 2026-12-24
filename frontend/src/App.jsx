import { useCallback, useEffect, useState } from 'react';
import { api, hasToken, onSessionExpired, setToken } from './api';
import Auth from './Auth';
import Student from './Student';
import Admin from './Admin';
import { Badge, Btn, Loading, Panel } from './ui';

const UUID_RE = /^\/courses\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
const homeFor = (u) => (u?.role === 'admin' ? '/professor' : '/student');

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

  const navigate = useCallback((to, { replace = false } = {}) => {
    if (window.location.pathname !== to) {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', to);
    }
    setPath(to);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const sync = () => setPath(window.location.pathname);
    window.addEventListener('popstate', sync);
    onSessionExpired(() => { setUser(null); navigate('/login', { replace: true }); });
    if (hasToken()) {
      api('/auth/me')
        .then((d) => setUser(d.user))
        .catch(() => setToken(null))
        .finally(() => setReady(true));
    }
    return () => window.removeEventListener('popstate', sync);
  }, [navigate]);

  const courseMatch = path.match(UUID_RE);
  const courseId = courseMatch?.[1] || null;
  const knownPath = path === '/' || path === '' || path === '/login' || path === '/student' || path === '/professor' || Boolean(courseId);

  // Role-based redirection once session state is known.
  useEffect(() => {
    if (!ready || !knownPath) return;
    if (!user) {
      if (path === '/student' || path === '/professor' || courseId) navigate('/login', { replace: true });
      return;
    }
    const target = homeFor(user);
    if (path === '/' || path === '' || path === '/login') navigate(target, { replace: true });
    else if (user.role === 'student' && path === '/professor') navigate('/student', { replace: true });
    else if (user.role === 'admin' && path === '/student') navigate('/professor', { replace: true });
  }, [ready, user, path, courseId, knownPath, navigate]);

  useEffect(() => {
    if (!knownPath) document.title = '404 — Handin';
    else if (!user) document.title = 'Handin — Student, Group & Assignment Management';
    else if (courseId) document.title = `Course — Handin`;
    else document.title = `Handin — ${user.role === 'admin' ? 'Professor dashboard' : 'Student dashboard'}`;
  }, [knownPath, user, courseId]);

  const signIn = (d) => {
    setToken(d.token);
    setUser(d.user);
    navigate(d.redirectTo || homeFor(d.user), { replace: true });
  };
  const signOut = () => {
    setToken(null);
    setUser(null);
    navigate('/login', { replace: true });
  };

  if (!knownPath) return <NotFound onHome={() => navigate(user ? homeFor(user) : '/')} />;
  if (!ready) return <div className="min-h-screen flex items-center justify-center"><Loading /></div>;
  if (!user) return <Auth onDone={signIn} />;

  const home = homeFor(user);
  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-spruce text-celadon md:w-64 md:min-h-screen p-5 flex md:flex-col justify-between gap-6 shrink-0">
        <div className="space-y-4">
          <button type="button" onClick={() => navigate(home)} className="text-left block group">
            <div className="font-display text-3xl font-bold group-hover:text-white transition-colors">handin</div>
            <p className="mt-0.5 text-xs uppercase tracking-wider text-celadon/60">
              {user.role === 'admin' ? 'Professor workspace' : 'Student workspace'}
            </p>
          </button>
          <nav className="hidden md:flex flex-col gap-1 pt-2" aria-label="Primary">
            <button
              type="button"
              onClick={() => navigate(home)}
              className={`rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors ${!courseId ? 'bg-celadon/15 text-white' : 'text-celadon/75 hover:bg-celadon/10 hover:text-white'}`}
            >
              {user.role === 'admin' ? 'Courses & Analytics' : 'My Courses'}
            </button>
            {courseId && (
              <div className="rounded-lg bg-rose/20 border border-rose/40 px-3 py-2 text-xs font-semibold text-celadon">
                Viewing course assignments
              </div>
            )}
          </nav>
        </div>

        <div className="flex md:flex-col items-end md:items-start gap-2 text-sm">
          <div>
            <div className="font-semibold text-white">{user.name}</div>
            {user.student_id && <div className="text-xs text-celadon/65">{user.student_id}</div>}
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-celadon/15 px-2.5 py-0.5 text-xs font-semibold text-celadon">{user.role === 'admin' ? 'Professor' : 'Student'}</span>
            <button type="button" onClick={signOut} className="underline underline-offset-4 text-celadon/75 hover:text-white">Sign out</button>
          </div>
        </div>
      </aside>

      <main className="flex-1 p-5 md:p-10 max-w-6xl w-full">
        {user.role === 'admin'
          ? <Admin courseId={courseId} navigate={navigate} />
          : <Student me={user} courseId={courseId} navigate={navigate} />}
      </main>
    </div>
  );
}
