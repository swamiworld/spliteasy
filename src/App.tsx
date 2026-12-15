import { useEffect, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, User } from 'firebase/auth';
import { auth } from './firebase';
import { createGroup, getMyCurrency, groupTotals, joinGroup, myBalanceQuick, readInvite, setHidden, touchLastSeen, watchGroups, watchHidden, Group, Invite } from './data';
import FeedbackModal from './Feedback';
import Admin from './Admin';
import { enablePush, pushState, refreshPush } from './push';
import { byRecent } from './recent';
import Modal from './Modal';
import { fmt, Currency, DEFAULT_CURRENCY } from './money';
import Icon from './Icon';
import GroupPage, { CurrencySelect } from './GroupPage';
import Account from './Account';
import LandingMore, { GroupMock } from './Landing';
import Support from './Support';
import { EarlyBirdWelcome } from './EarlyBird';
import { Theme, useTheme } from './theme';
import { ADMIN_UIDS, APP, LIMITS } from './appConfig';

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

export function Footer({ onFeedback }: { onFeedback?: () => void }) {
  return (
    <footer className="footer">
      {onFeedback && <button onClick={onFeedback}><Icon name="message" size={14} />Feedback</button>}
      {APP.donate.upiId && <a href="#/support" className="love"><Icon name="heart" size={14} />Support {APP.name}</a>}
      {APP.supportEmail && <a href={`mailto:${APP.supportEmail}`}>Contact</a>}
      <a href="./privacy.html">Privacy</a>
      <a href="./terms.html">Terms</a>
    </footer>
  );
}

function Landing({ theme, toggle, inviting }: { theme: Theme; toggle: () => void; inviting: boolean }) {
  return (
    <div className="landing">
      <ThemeToggle theme={theme} toggle={toggle} className="corner" />
      <div className="hero">
        <div className="hero-text">
          {inviting && (
            <div className="invite-card" role="status">
              <span className="invite-ico"><Icon name="users" size={22} /></span>
              <div>
                <div className="invite-title">You've been invited to a group</div>
                <div className="invite-sub">Sign in to see who's in it and join.</div>
              </div>
            </div>
          )}
          <h1>{APP.name}</h1>
          <p className="tagline">Share the fun, split the cost.</p>
          <p className="lead">Split trip, flat and dinner expenses with friends. See who owes whom, and settle up in the fewest payments.</p>
          <button className="primary big" onClick={signIn}>{inviting ? 'Sign in with Google to join' : 'Sign in with Google'}</button>
          <p className="muted small-text trust">No ads · Works on phone and desktop</p>
        </div>
        <GroupMock />
      </div>
      <LandingMore onSignIn={signIn} />
      <nav className="guides" aria-label="Guides">
        <span>Guides:</span>
        <a href="./split-trip-expenses.html">Splitting trip expenses</a>
        <a href="./flatmate-expenses.html">Rent and bills with flatmates</a>
        <a href="./splitwise-alternative.html">A Splitwise alternative</a>
      </nav>
      <Footer />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const hash = useHash();
  const { theme, toggle } = useTheme();
  const [feedback, setFeedback] = useState(false);
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  useEffect(() => { if (user) { touchLastSeen(user.uid); refreshPush(user.uid); } }, [user]);

  const invite = hash.match(/^#\/i\/([\w-]+)$/);
  const oldJoin = hash.match(/^#\/join\/(.+)$/);
  const grp = hash.match(/^#\/g\/(.+)$/);

  if (user === undefined) return <div className="center">Loading…</div>;

  // The Support page is public, so it can be linked from anywhere.
  if (!user && hash === '#/support')
    return <div className="app"><header><a href="#/" className="logo"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="28" height="28" />{APP.name}</a></header><Support /><Footer /></div>;
  if (!user) return <Landing theme={theme} toggle={toggle} inviting={!!invite} />;

  const isAdmin = ADMIN_UIDS.includes(user.uid);
  let page;
  if (invite) page = <Join token={invite[1]} user={user} />;
  else if (oldJoin) page = <main><p className="err">This invite link has expired. Ask a group member to send you a new one.</p><a href="#/">Go to your groups</a></main>;
  else if (grp) page = <GroupPage id={grp[1]} user={user} />;
  else if (hash === '#/account') page = <Account user={user} />;
  else if (hash === '#/support') page = <Support />;
  else if (hash === '#/admin' && isAdmin) page = <Admin />;
  else page = <Groups key={user.uid} user={user} />;

  return (
    <div className="app">
      <header>
        <a href="#/" className="logo"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="28" height="28" />{APP.name}</a>
        <div className="hdr-right">
          <ThemeToggle theme={theme} toggle={toggle} />
          {isAdmin && <a className="link" href="#/admin">Admin</a>}
          <a className="link" href="#/account">Account</a>
          <button className="link" onClick={() => signOut(auth)}>Sign out</button>
        </div>
      </header>
      {page}
      {!invite && <EarlyBirdWelcome user={user} />}
      <Footer onFeedback={() => setFeedback(true)} />
      {feedback && <FeedbackModal user={user} onClose={() => setFeedback(false)} />}
    </div>
  );
}

function Groups({ user }: { user: User }) {
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [hidden, setHiddenIds] = useState<string[]>([]);
  const [showHidden, setShowHidden] = useState(false);
  const [creating, setCreating] = useState(false);
  const [currency, setCurrency] = useState<Currency>(DEFAULT_CURRENCY);
  const [totals, setTotals] = useState<Record<string, { count: number; total: number }>>({});
  useEffect(() => watchGroups(user.uid, setGroups), [user.uid]);
  useEffect(() => { if (creating) getMyCurrency(user.uid).then(setCurrency); }, [creating, user.uid]);
  useEffect(() => watchHidden(user.uid, setHiddenIds), [user.uid]);
  // Refresh my balance per group whenever the list changes (or the page is opened again).
  const ids = groups?.map((g) => g.id).join(',');
  useEffect(() => {
    if (!groups) return;
    let live = true;
    Promise.all(groups.map(async (g) => [g.id, await myBalanceQuick(g, user.uid).catch(() => NaN)] as const))
      .then((pairs) => live && setBalances(Object.fromEntries(pairs)));
    // Number of expenses and their total per group, for the list.
    Promise.all(groups.map(async (g) => [g.id, await groupTotals(g.id).catch(() => null)] as const))
      .then((pairs) => live && setTotals(Object.fromEntries(pairs.filter((p) => p[1]) as [string, { count: number; total: number }][])));
    return () => { live = false; };
  }, [ids, user.uid]);

  async function create() {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const id = await createGroup(name.trim(), user, currency);
      setName('');
      setCreating(false);
      location.hash = `#/g/${id}`;
    } catch (e: any) { alert(`Could not create the group: ${e.message}`); }
    setBusy(false);
  }
  const sorted = groups ? byRecent(groups) : [];
  const hiddenCount = sorted.filter((g) => hidden.includes(g.id)).length;
  const shown = showHidden ? sorted : sorted.filter((g) => !hidden.includes(g.id));
  const unhide = (gid: string) => setHidden(user.uid, gid, false).catch((e) => alert(e.message));

  return (
    <main>
      <div className="between">
        <h2>Your groups</h2>
        <button className="primary" onClick={() => setCreating(true)}>＋ Create group</button>
      </div>
      <PushPrompt uid={user.uid} />
      {groups && groups.length > 0 && <OverallTotal groups={groups} balances={balances} hiddenCount={hiddenCount} />}
      {groups === null ? <p className="muted">Loading…</p> : groups.length === 0 && <p className="muted">No groups yet. Create one, or open an invite link a friend sent you.</p>}
      {hiddenCount > 0 && (
        <label className="switch">
          <input type="checkbox" role="switch" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
          <span className="track" aria-hidden="true" />
          Show hidden groups ({hiddenCount})
        </label>
      )}
      {groups && groups.length > 0 && shown.length === 0 && <p className="muted">All your groups are hidden. Turn on “Show hidden groups” to see them.</p>}
      {shown.length > 0 && (
        <ul className="list">
          {shown.map((g) => {
            const isHidden = hidden.includes(g.id);
            return (
              <li key={g.id} className={isHidden ? 'between is-hidden' : undefined}>
                <a href={`#/g/${g.id}`} className="between grow">
                  <span className="grow">
                    <span className="gname">{g.name}</span>
                    {isHidden && <span className="badge">hidden</span>}
                    <span className="gmeta">
                      <span title="Members" aria-label={`${g.memberIds.length} members`}><Icon name="users" size={14} />{g.memberIds.length}</span>
                      {totals[g.id] && <>
                        <span title="Expenses" aria-label={`${totals[g.id].count} expenses`}><Icon name="receipt" size={14} />{totals[g.id].count}</span>
                        <span title="Total spent">{fmt(totals[g.id].total, g.currency)}</span>
                      </>}
                    </span>
                  </span>
                  <BalanceTag v={balances[g.id]} cur={g.currency} />
                </a>
                {isHidden && <button className="link" onClick={() => unhide(g.id)}>Unhide</button>}
              </li>
            );
          })}
        </ul>
      )}
      {creating && (
        <Modal title="Create a group" onClose={() => { setCreating(false); setName(''); }}>
          <label>Group name
            <input autoFocus placeholder="e.g. Goa Trip, Flat 4B" maxLength={LIMITS.groupName} value={name}
              onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
          </label>
          <label>Currency
            <CurrencySelect value={currency} onChange={setCurrency} />
          </label>
          <p className="muted small-text">You'll be the group's admin. After creating it, use “Invite people” to add friends.</p>
          <div className="row">
            <button className="primary" disabled={busy || !name.trim()} onClick={create}>{busy ? 'Creating…' : 'Create'}</button>
            <button onClick={() => { setCreating(false); setName(''); }}>Cancel</button>
          </div>
        </Modal>
      )}
    </main>
  );
}

/** My position across all groups: net total, plus the owe / get-back split when both exist. One line per currency. */
function OverallTotal({ groups, balances, hiddenCount }: { groups: Group[]; balances: Record<string, number>; hiddenCount: number }) {
  const vals = groups.map((g) => balances[g.id]);
  if (vals.some((v) => v === undefined)) return <div className="overall muted">Working out your balances…</div>;
  const byCur = new Map<Currency, { owe: number; back: number }>();
  for (const g of groups) {
    const v = balances[g.id];
    if (Number.isNaN(v)) continue;
    const t = byCur.get(g.currency) ?? { owe: 0, back: 0 };
    if (v < 0) t.owe -= v; else t.back += v;
    byCur.set(g.currency, t);
  }
  const rows = [...byCur].filter(([, t]) => t.owe || t.back);
  const one = rows.length === 1 ? rows[0][1].back - rows[0][1].owe : 0;
  const failed = vals.some((v) => Number.isNaN(v));
  return (
    <section className={`overall ${one > 0 ? 'is-pos' : one < 0 ? 'is-neg' : ''}`} aria-label="Overall balance across all groups">
      {rows.length === 0 && <>
        <div className="overall-label">Across all groups</div>
        <div className="overall-net">You're all settled up</div>
      </>}
      {rows.map(([cur, { owe, back }]) => {
        const net = back - owe;
        return (
          <div key={cur} className="overall-row">
            <div className="overall-label">{net > 0 ? 'You get back overall' : net < 0 ? 'You owe overall' : `Settled up in ${cur}`}</div>
            {net !== 0 && <div className={`overall-net ${net > 0 ? 'pos' : 'neg'}`}>{fmt(Math.abs(net), cur)}</div>}
            {owe > 0 && back > 0 && <>
              <div className="overall-bar" aria-hidden="true">
                <span className="get" style={{ flexGrow: back }} />
                <span className="owe" style={{ flexGrow: owe }} />
              </div>
              <div className="overall-legend">
                <span className="pos">Owed to you {fmt(back, cur)}</span>
                <span className="neg">You owe {fmt(owe, cur)}</span>
              </div>
            </>}
          </div>
        );
      })}
      {(failed || hiddenCount > 0) && (
        <div className="overall-note">
          {failed && 'Some groups could not be loaded. '}
          {hiddenCount > 0 && `Includes ${hiddenCount} hidden ${hiddenCount === 1 ? 'group' : 'groups'}.`}
        </div>
      )}
    </section>
  );
}

function BalanceTag({ v, cur }: { v: number | undefined; cur: Currency }) {
  if (v === undefined) return <span className="muted small-text">…</span>;
  if (Number.isNaN(v)) return null;
  if (v === 0) return <span className="muted small-text">settled up</span>;
  return (
    <span className={`gbal ${v > 0 ? 'pos' : 'neg'}`}>
      <small>{v > 0 ? 'you get back' : 'you owe'}</small>{fmt(Math.abs(v), cur)}
    </span>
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

/** One-time invitation to turn on notifications; hidden once answered or dismissed. */
function PushPrompt({ uid }: { uid: string }) {
  const KEY = 'splitezy-push-asked';
  const [show, setShow] = useState(() => pushState() === 'off' && !localStorage.getItem(KEY));
  const [busy, setBusy] = useState(false);
  if (!show) return null;
  const close = () => { localStorage.setItem(KEY, '1'); setShow(false); };
  return (
    <div className="notice between">
      <span>🔔 Get notified when friends add or change expenses that include you.</span>
      <span className="row tight">
        <button className="primary" disabled={busy} onClick={async () => {
          setBusy(true);
          try { await enablePush(uid); } catch (e: any) { alert(e.message); }
          close();
        }}>Turn on</button>
        <button className="link" aria-label="Not now" onClick={close}>Not now</button>
      </span>
    </div>
  );
}
