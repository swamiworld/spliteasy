import { useState } from 'react';
import type { User } from 'firebase/auth';
import Modal from './Modal';
import { sendFeedback, FeedbackKind } from './data';
import { APP } from './appConfig';

/** Suggestion / problem report popup. Only the app operator can read what is sent. */
export default function FeedbackModal({ user, onClose }: { user: User; onClose: () => void }) {
  const [kind, setKind] = useState<FeedbackKind>('suggestion');
  const [message, setMessage] = useState('');
  const [reply, setReply] = useState(false);
  const [state, setState] = useState<'' | 'sending' | 'sent'>('');
  const [err, setErr] = useState('');

  async function send() {
    if (!message.trim()) return;
    setState('sending'); setErr('');
    try {
      await sendFeedback({
        uid: user.uid, name: (user.displayName || 'User').slice(0, 60), kind, message: message.trim().slice(0, 2000),
        ...(reply && user.email ? { contact: user.email.slice(0, 100) } : {}),
        page: location.hash.replace(/#\/(g|i)\/[\w-]+/, '#/$1/…').slice(0, 200),
      });
      setState('sent');
    } catch (e: any) { setErr(e.message); setState(''); }
  }

  if (state === 'sent')
    return (
      <Modal title="Thank you!" onClose={onClose}>
        <p>Your {kind === 'problem' ? 'report' : 'message'} reached the {APP.name} team. Every message is read.</p>
        <div className="row"><button className="primary" onClick={onClose}>Close</button></div>
      </Modal>
    );

  return (
    <Modal title="Send feedback" onClose={onClose}>
      <div className="seg" role="group" aria-label="Type">
        {([['suggestion', '💡 Suggestion'], ['problem', '🐞 Problem'], ['other', '💬 Other']] as const).map(([k, l]) => (
          <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>
        ))}
      </div>
      <textarea rows={6} maxLength={2000} autoFocus value={message} onChange={(e) => setMessage(e.target.value)}
        placeholder={kind === 'problem' ? 'What went wrong? What did you expect to happen?' : 'What would make the app better for you?'} />
      <div className="muted small-text right">{message.length}/2000</div>
      {user.email && (
        <label className="check"><input type="checkbox" checked={reply} onChange={(e) => setReply(e.target.checked)} /> You may reply to me at {user.email}</label>
      )}
      {err && <p className="err">{err}</p>}
      <div className="row">
        <button className="primary" disabled={!message.trim() || state === 'sending'} onClick={send}>{state === 'sending' ? 'Sending…' : 'Send'}</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}
