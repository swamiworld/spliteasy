import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { Transfer } from './balances';
import { getMyUpi, saveExpense, setMyUpi, Group } from './data';
import { fmt } from './money';
import Icon from './Icon';
import Modal from './Modal';
import { APP } from './appConfig';
import { appUrl, isMobile, upiPayLink, whatsappLink } from './upi';

/** QR code image for any text (lazy-loads the QR library). */
export function QrImage({ text, size = 240 }: { text: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    import('qrcode').then((q) => q.toDataURL(text, { margin: 1, width: size })).then((u) => live && setSrc(u)).catch(() => {});
    return () => { live = false; };
  }, [text, size]);
  return src ? <img src={src} width={size} height={size} alt="QR code" className="qr" /> : <div className="qrph" style={{ width: size, height: size }}>Loading QR…</div>;
}

export function InviteQrModal({ group, link, onClose }: { group: Group; link: string; onClose: () => void }) {
  return (
    <Modal title={`Join “${group.name}”`} onClose={onClose} closeOnBackdrop>
      <div className="qrbox">
        {link ? <QrImage text={link} size={260} /> : <p className="muted">The invite link is being set up…</p>}
        <p className="small-text">Ask your friends to scan this with their phone camera. They sign in with Google and join the group.</p>
      </div>
      <div className="row"><button onClick={onClose}>Close</button></div>
    </Modal>
  );
}

/** Add, change or remove my UPI ID (saved to my account and copied into all my groups). */
export function UpiModal({ user, onClose, onSaved }: { user: User; onClose: () => void; onSaved?: (upi: string) => void }) {
  const [upi, setUpi] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { getMyUpi(user.uid).then(setUpi); }, [user.uid]);
  async function save(v: string) {
    setBusy(true); setErr('');
    try { await setMyUpi(user.uid, v); onSaved?.(v.trim()); onClose(); } catch (e: any) { setErr(e.message); }
    setBusy(false);
  }
  return (
    <Modal title="Your UPI ID" onClose={onClose}>
      <p className="small-text">Friends in your groups see it, so they can pay you in one tap. Find it in your UPI app under your profile (for example <b>name@okhdfcbank</b>).</p>
      <input placeholder="name@bank" autoFocus value={upi ?? ''} disabled={upi === null} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        onChange={(e) => setUpi(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && upi && save(upi)} />
      {err && <p className="err">{err}</p>}
      <div className="row">
        <button className="primary" disabled={busy || !upi?.trim()} onClick={() => save(upi!)}>{busy ? 'Saving…' : 'Save'}</button>
        {upi && <button disabled={busy} onClick={() => save('')}>Remove</button>}
        <button onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

type Pending = Transfer & { upi?: string };

/** My part of settling up: pay what I owe (UPI), or remind people who owe me (WhatsApp). */
export function SettleCard({ group, transfers, user, myName, name, onRecord }: {
  group: Group; transfers: Transfer[]; user: User; myName: string; name: (u: string) => string;
  onRecord: (t: Transfer) => void;
}) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [editUpi, setEditUpi] = useState(false);
  const me = user.uid;
  const myUpi = group.members[me]?.upi || '';
  const owe = transfers.filter((t) => t.from === me);
  const owed = transfers.filter((t) => t.to === me);

  // After the UPI app opens and the person comes back, ask whether the payment went through.
  useEffect(() => {
    if (!pending || confirming) return;
    const back = () => document.visibilityState === 'visible' && setConfirming(true);
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [pending, confirming]);

  if (!owe.length && !owed.length) return null;
  const note = `${APP.name}: ${group.name}`;
  const done = () => { setPending(null); setConfirming(false); };

  function remindText(t: Transfer) {
    const who = group.members[t.from]?.name ?? 'there';
    return [
      `Hi ${who}, a reminder from ${APP.name}: you owe me ${fmt(t.amount, group.currency)} in “${group.name}”.`,
      myUpi && group.currency === 'INR' ? `You can pay me by UPI: ${myUpi}` : '',
      `Details: ${appUrl(`#/g/${group.id}`)}`,
    ].filter(Boolean).join('\n');
  }

  return (
    <div className="settle-card">
      <h3>Your settle-ups</h3>
      <ul className="list">
        {owe.map((t) => {
          // UPI only moves rupees.
          const upi = group.currency === 'INR' ? group.members[t.to]?.upi : undefined;
          return (
            <li key={`o${t.to}`} className="between wrap">
              <span>You owe <b>{name(t.to)}</b> <span className="neg">{fmt(t.amount, group.currency)}</span></span>
              <span className="row tight">
                {upi && (isMobile()
                  ? <a className="btnlike primary" href={upiPayLink(upi, group.members[t.to].name, t.amount, note)} onClick={() => setPending({ ...t, upi })}>Pay {fmt(t.amount, group.currency)}</a>
                  : <button className="primary" onClick={() => { setPending({ ...t, upi }); setConfirming(true); }}>Pay {fmt(t.amount, group.currency)}</button>)}
                <button onClick={() => onRecord(t)}>{upi ? 'Paid another way' : 'Record payment'}</button>
              </span>
              {!upi && group.currency === 'INR' && <div className="muted small-text full">{name(t.to)} hasn't added a UPI ID yet.</div>}
            </li>
          );
        })}
        {owed.map((t) => (
          <li key={`r${t.from}`} className="between wrap">
            <span><b>{name(t.from)}</b> owes you <span className="pos">{fmt(t.amount, group.currency)}</span></span>
            <a className="btnlike wa icon" href={whatsappLink(remindText(t))} target="_blank" rel="noopener" aria-label={`Remind ${name(t.from)} on WhatsApp`} title="Remind on WhatsApp"><Icon name="whatsapp" size={20} /></a>
          </li>
        ))}
      </ul>
      {owed.length > 0 && !myUpi && group.currency === 'INR' && (
        <p className="small-text muted">
          Add your UPI ID so friends can pay you in one tap. <button className="link" onClick={() => setEditUpi(true)}>Add UPI ID</button>
        </p>
      )}
      {editUpi && <UpiModal user={user} onClose={() => setEditUpi(false)} />}

      {pending && confirming && (
        <Modal title={`Pay ${group.members[pending.to]?.name ?? ''}`} onClose={done}>
          {!isMobile() && (
            <div className="qrbox">
              <QrImage text={upiPayLink(pending.upi!, group.members[pending.to]?.name ?? '', pending.amount, note)} />
              <p className="small-text">Scan with any UPI app on your phone. {fmt(pending.amount, group.currency)} is filled in.</p>
            </div>
          )}
          <p className="between upi">
            <span>UPI ID: <b>{pending.upi}</b></span>
            <button className="link" onClick={() => navigator.clipboard.writeText(pending.upi!).then(() => alert('UPI ID copied'))}>Copy</button>
          </p>
          {isMobile() && <p className="muted small-text">If your UPI app declined the payment, pay to this UPI ID from the app instead.</p>}
          <p><b>Did you pay {fmt(pending.amount, group.currency)}?</b> Recording it updates everyone's balances.</p>
          <div className="row">
            <button className="primary" onClick={async () => {
              try {
                await saveExpense(group.id, null, {
                  type: 'settlement', description: 'UPI payment', amount: pending.amount, paidBy: me,
                  splits: { [pending.to]: pending.amount }, date: Date.now(), createdBy: me, createdAt: Date.now(),
                }, { uid: me, name: myName }, null);
                done();
              } catch (e: any) { alert(`Could not record it: ${e.message}`); }
            }}>Yes, record payment</button>
            <button onClick={done}>Not yet</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
