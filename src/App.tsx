import { useEffect, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, User } from 'firebase/auth';
import { auth } from './firebase';
import { createGroup, joinGroup, readInvite, watchGroups, Group, Invite } from './data';
import GroupPage from './GroupPage';
import Account from './Account';
import Support from './Support';
import { Theme, useTheme } from './theme';
import { APP, LIMITS } from './appConfig';

function ThemeToggle({ theme, toggle, className = '' }: { theme: Theme; toggle: () => void; className?: string }) {
  const to = theme === 'dark' ? 'light' : 'dark';
  return (
    <button className={`link theme ${className}`} onClick={toggle} aria-label={`Switch to ${to} mode`} title={`Switch to ${to} mode`}>
      {theme === 'dark' ? '☀️' : '🌙'}
    </button>
  );
}

function useHash() {
  const [h, setH] = useState(location.hash || '#/');
  useEffect(() => {
    const f = () => setH(location.hash || '#/');
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h;
}

// The emulator's fake login works more reliably as a redirect; the real site uses a popup.
const signIn = () => (import.meta.env.VITE_EMULATORS ? signInWithRedirect : signInWithPopup)(auth, new GoogleAuthProvider()).catch((e) => {
  if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') alert(e.message);
});

export function Footer() {
  return (
    <footer className="footer">
      <a href="./privacy.html">Privacy</a>
      <a href="./terms.html">Terms</a>
      {APP.donate.upiId && <a href="#/support">Support {APP.name} ❤️</a>}
      {APP.supportEmail && <a href={`mailto:${APP.supportEmail}`}>Contact</a>}
    </footer>
  );
}

function Landing({ theme, toggle, inviting }: { theme: Theme; toggle: () => void; inviting: boolean }) {
  return (
    <div className="landing">
      <ThemeToggle theme={theme} toggle={toggle} className="corner" />
      <h1>{APP.name}</h1>
      <p className="lead">Split trip, flat and dinner expenses with friends. See who owes whom, and settle up in the fewest payments.</p>
      {inviting && <p className="notice">You've been invited to a group. Sign in to join it.</p>}
      <button className="primary big" onClick={signIn}>Sign in with Google</button>
      <ul className="features">
        <li><b>Split equally or by exact amounts</b><span>Paise-accurate, in ₹.</span></li>
        <li><b>Simple settle-up</b><span>The fewest payments to clear every balance.</span></li>
        <li><b>Bill photos and history</b><span>Attach bills; every edit and delete is logged.</span></li>
        <li><b>PDF reports</b><span>Share a colourful summary with the group.</span></li>
      </ul>
      <p className="muted small-text">Free to use. No ads. Works on phone and desktop: add it to your home screen.</p>
      <Footer />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const hash = useHash();
  const { theme, toggle } = useTheme();
  useEffect(() => onAuthStateChanged(auth, setUser), []);

  const invite = hash.match(/^#\/i\/([\w-]+)$/);
  const oldJoin = hash.match(/^#\/join\/(.+)$/);
  const grp = hash.match(/^#\/g\/(.+)$/);

  if (user === undefined) return <div className="center">Loading…</div>;

  // The Support page is public, so it can be linked from anywhere.
  if (!user && hash === '#/support')
    return <div className="app"><header><a href="#/" className="logo">{APP.name}</a></header><Support /><Footer /></div>;
  if (!user) return <Landing theme={theme} toggle={toggle} inviting={!!invite} />;

  let page;
  if (invite) page = <Join token={invite[1]} user={user} />;
  else if (oldJoin) page = <main><p className="err">This invite link has expired. Ask a group member to send you a new one.</p><a href="#/">Go to your groups</a></main>;
  else if (grp) page = <GroupPage id={grp[1]} user={user} />;
  else if (hash === '#/account') page = <Account user={user} />;
  else if (hash === '#/support') page = <Support />;
  else page = <Groups user={user} />;

  return (
    <div className="app">
      <header>
        <a href="#/" className="logo">{APP.name}</a>
        <div className="hdr-right">
          <ThemeToggle theme={theme} toggle={toggle} />
          <a className="link" href="#/account">Account</a>
          <button className="link" onClick={() => signOut(auth)}>Sign out</button>
        </div>
      </header>
      {page}
      <Footer />
    </div>
  );
}

function Groups({ user }: { user: User }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => watchGroups(user.uid, setGroups), [user.uid]);

  async function create() {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const id = await createGroup(name.trim(), user);
      setName('');
      location.hash = `#/g/${id}`;
    } catch (e: any) { alert(`Could not create the group: ${e.message}`); }
    setBusy(false);
  }
  return (
    <main>
      <h2>Your groups</h2>
      {groups === null ? <p className="muted">Loading…</p> : groups.length === 0 && <p className="muted">No groups yet. Create one below, or open an invite link a friend sent you.</p>}
      <ul className="list">
        {groups?.map((g) => (
          <li key={g.id}><a href={`#/g/${g.id}`}>{g.name}<span className="muted"> · {g.memberIds.length} members</span></a></li>
        ))}
      </ul>
      <div className="row">
        <input placeholder="New group name" maxLength={LIMITS.groupName} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
        <button className="primary" disabled={busy} onClick={create}>Create</button>
      </div>
    </main>
  );
}

function Join({ token, user }: { token: string; user: User }) {
  const [inv, setInv] = useState<Invite | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { readInvite(token).then(setInv).catch(() => setInv(null)); }, [token]);

  async function join() {
    if (!inv) return;
    setBusy(true);
    try {
      await joinGroup(inv, token, user);
      location.hash = `#/g/${inv.groupId}`;
    } catch {
      setErr('Could not join. The link may have been reset, or the group is full.');
      setBusy(false);
    }
  }

  if (inv === undefined) return <main><p className="muted">Checking invite…</p></main>;
  if (inv === null) return <main><p className="err">This invite link is not valid any more. Ask a group member for a new one.</p><a href="#/">Go to your groups</a></main>;
  return (
    <main>
      <h2>Join “{inv.groupName}”?</h2>
      <p className="muted">Members of the group will see your name ({user.displayName || 'Member'}) and profile photo. You can change your name inside the group later.</p>
      {err && <p className="err">{err}</p>}
      <div className="row">
        <button className="primary" disabled={busy} onClick={join}>{busy ? 'Joining…' : 'Join group'}</button>
        <a className="btnlike" href="#/">Not now</a>
      </div>
    </main>
  );
}
