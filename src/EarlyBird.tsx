// Early-bird membership: every account made so far is free for life. There is no cut-off or counter yet, so the app
// never mentions a number; it only tells people they joined early.
import { useState } from 'react';
import type { User } from 'firebase/auth';
import Modal from './Modal';
import { APP } from './appConfig';
import { fmtDate } from './dates';

const seenKey = (uid: string) => `splitezy-earlybird-${uid}`;

/** When the account was made (from Firebase Auth, so it cannot be edited from the app). */
export const memberSince = (u: User) => {
  const t = Date.parse(u.metadata.creationTime ?? '');
  return Number.isNaN(t) ? null : t;
};

/** Account page row text. */
export function subscriptionText(u: User) {
  const since = memberSince(u);
  return { plan: 'Lifetime free', note: since ? `Early-bird member since ${fmtDate(since)}` : 'Early-bird member' };
}

/** One-time welcome for each account (new sign-ups and everyone who joined before this existed). */
export function EarlyBirdWelcome({ user }: { user: User }) {
  const [show, setShow] = useState(() => {
    try { return !localStorage.getItem(seenKey(user.uid)); } catch { return false; }
  });
  if (!show) return null;
  const close = () => { try { localStorage.setItem(seenKey(user.uid), '1'); } catch { /* private mode */ } setShow(false); };
  return (
    <Modal title="You're an early bird! 🎉" onClose={close}>
      <div className="earlybird">
        <div className="eb-badge" aria-hidden="true">🐦</div>
        <p className="eb-lead">
          Welcome to {APP.name}{user.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}! Because you joined early,
          you're now a <b>lifetime free member</b>.
        </p>
        <ul className="eb-perks">
          <li>Every feature included</li>
          <li>No subscription to pay, ever</li>
          <li>Our thank-you for being one of the first</li>
        </ul>
        <p className="muted small-text">You'll see it on your Account page, under Subscription.</p>
        <button className="primary big eb-go" onClick={close}>Start splitting</button>
      </div>
    </Modal>
  );
}
