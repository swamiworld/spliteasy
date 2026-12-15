import { useEffect, useState } from 'react';
import { deleteUser, GoogleAuthProvider, reauthenticateWithPopup, User } from 'firebase/auth';
import { eraseMyData, getMyCurrency, getMyUpi, setMyCurrency, unsettledGroups, Group } from './data';
import { CurrencySelect } from './GroupPage';
import { UpiModal } from './Settle';
import { disablePush, enablePush, pushState, PushState } from './push';
import { fmt, Currency } from './money';
import { APP } from './appConfig';
import { subscriptionText } from './EarlyBird';

export default function Account({ user }: { user: User }) {
  const [status, setStatus] = useState('');
  const [blocked, setBlocked] = useState<{ group: Group; balance: number }[]>([]);
  const [upi, setUpi] = useState<string | null>(null);
  const [editUpi, setEditUpi] = useState(false);
  const [push, setPush] = useState<PushState>(pushState());
  const [pushBusy, setPushBusy] = useState(false);
  const [currency, setCurrency] = useState<Currency | null>(null);
  useEffect(() => { getMyUpi(user.uid).then(setUpi); getMyCurrency(user.uid).then(setCurrency); }, [user.uid]);
  const changeCurrency = (c: Currency) => { setCurrency(c); setMyCurrency(user.uid, c).catch((e) => alert(e.message)); };

  async function togglePush() {
    setPushBusy(true);
    try { push === 'on' ? await disablePush(user.uid) : await enablePush(user.uid); } catch (e: any) { alert(e.message); }
    setPush(pushState()); setPushBusy(false);
  }

  async function remove() {
    const typed = prompt(
      'Delete your account?\n\n' +
      '• You are removed from every group, and your name there becomes “Deleted user”.\n' +
      '• Groups where you are the only member are deleted with all their data.\n' +
      '• Entries you shared with others stay, because they are part of their records.\n\n' +
      'This cannot be undone. Type DELETE to confirm.',
    );
    if (typed?.trim().toUpperCase() !== 'DELETE') return;
    setBlocked([]);
    try {
      // Confirm it is really you first (Firebase needs a recent sign-in to delete an account).
      setStatus('Confirm with Google…');
      await reauthenticateWithPopup(user, new GoogleAuthProvider());
      setStatus('Checking your balances…');
      const open = await unsettledGroups(user.uid);
      if (open.length) { setBlocked(open); setStatus(''); return; }
      setStatus('Deleting your data…');
      await eraseMyData(user.uid);
      await deleteUser(user);
      location.hash = '#/';
      alert('Your account has been deleted.');
    } catch (e: any) {
      setStatus('');
      if (e.code !== 'auth/popup-closed-by-user') alert(`Could not delete the account: ${e.message}`);
    }
  }

  return (
    <main>
      <h2>Account</h2>
      <ul className="list">
        <li className="between"><span className="muted">Name</span><span>{user.displayName}</span></li>
        <li className="between"><span className="muted">Google account</span><span>{user.email}</span></li>
        <li className="between">
          <span className="muted">Subscription</span>
          <span className="sub-plan"><b>{subscriptionText(user).plan}</b><small>{subscriptionText(user).note}</small></span>
        </li>
        <li className="between">
          <span className="muted">UPI ID</span>
          <span>{upi === null ? '…' : upi || <span className="muted">not added</span>} <button className="link" onClick={() => setEditUpi(true)}>{upi ? 'Change' : 'Add'}</button></span>
        </li>
        <li className="between">
          <span className="muted">Currency for new groups</span>
          {currency ? <span className="cur-pick"><CurrencySelect value={currency} onChange={changeCurrency} /></span> : <span>…</span>}
        </li>
        {APP.vapidKey && <li className="between">
          <span className="muted">Notifications</span>
          <span>
            {push === 'on' && <>On for this device <button className="link" disabled={pushBusy} onClick={togglePush}>Turn off</button></>}
            {push === 'off' && <button className="primary" disabled={pushBusy} onClick={togglePush}>🔔 Turn on</button>}
            {push === 'blocked' && <span className="muted small-text">Blocked in your browser's site settings</span>}
            {push === 'needs-install' && <span className="muted small-text">Add {APP.name} to your Home Screen first (Share → Add to Home Screen), then open it from there</span>}
            {push === 'unsupported' && <span className="muted small-text">Not available in this browser</span>}
          </span>
        </li>}
      </ul>
      {editUpi && <UpiModal user={user} onClose={() => setEditUpi(false)} onSaved={setUpi} />}
      <p className="muted small-text">
        Your email is never shown to other members. They see the name you use in each group (change it from the group page) and your Google profile photo.
      </p>

      <p className="muted small-text">
        New groups you create start in your chosen currency; the group admin can change a group's currency from its ⋯ menu.
        Your UPI ID is shown to members of your groups so they can pay you. Notifications are sent when someone adds, edits or
        deletes an expense that includes you.
      </p>

      <h3>Your data</h3>
      <p className="small-text">
        Download any group's expenses, balances and history as a PDF from the group's <b>Expenses</b> tab.
        For anything else, including corrections or questions about your data,
        {APP.supportEmail ? <> email <a href={`mailto:${APP.supportEmail}`}>{APP.supportEmail}</a>.</> : ' use the contact link below.'}
      </p>

      <h3>Delete account</h3>
      <p className="small-text">You need to be settled up (zero balance) in every group you share with others.</p>
      {blocked.length > 0 && (
        <div className="notice">
          Settle up first in:
          <ul>
            {blocked.map(({ group, balance }) => (
              <li key={group.id}><a href={`#/g/${group.id}`}>{group.name}</a>: you {balance > 0 ? 'get back' : 'owe'} {fmt(Math.abs(balance), group.currency)}</li>
            ))}
          </ul>
        </div>
      )}
      <button className="danger-btn" disabled={!!status} onClick={remove}>{status || 'Delete my account'}</button>

      <p className="muted small-text uid">User ID: <code>{user.uid}</code></p>
    </main>
  );
}
