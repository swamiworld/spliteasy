// The extra sign-in page sections shown on wide screens: app mock-ups, how it works, and what it does.
// The mock-ups are drawn with the app's own styles (not screenshots), so they stay sharp, follow the theme
// and never show anyone's real data.
import type { CSSProperties } from 'react';
import Icon, { IconName } from './Icon';
import { KindBadge } from './GroupPage';
import { fmt } from './money';
import { APP } from './appConfig';

const r = (rupees: number) => fmt(Math.round(rupees * 100), 'INR');

// One made-up trip; the balances and payments below are worked out from these expenses.
const TRIP = [
  { d: 'Villa stay (2 nights)', who: 'You', amt: 14000, when: 'Fri 12:30' },
  { d: 'Water sports tickets', who: 'You', amt: 4800, when: 'Sat 11:05' },
  { d: 'Beach shack dinner', who: 'Priya', amt: 3200, when: 'Sat 21:40' },
  { d: 'Petrol', who: 'Meera', amt: 1500, when: 'Sun 09:15' },
  { d: 'Cab to Baga', who: 'Arjun', amt: 850, when: 'Sun 18:20' },
];
const PEOPLE: [string, number][] = [['You', 12712.5], ['Priya', -2887.5], ['Meera', -4587.5], ['Arjun', -5237.5]];

function Phone({ title, children, tilt }: { title: string; children: React.ReactNode; tilt?: 'left' | 'right' }) {
  return (
    <div className={`phone ${tilt ?? ''}`} aria-hidden="true">
      <div className="phone-notch" />
      <div className="phone-bar"><span className="phone-logo">{APP.name}</span><span className="phone-dots">•••</span></div>
      <div className="phone-title">{title}</div>
      {children}
    </div>
  );
}

export function GroupMock() {
  return (
    <Phone title="Goa trip 🏖️">
      <div className="mock-chips">
        {PEOPLE.map(([n, v]) => (
          <div key={n} className={`mock-chip ${v > 0 ? 'pos' : 'neg'}`}>
            <span>{n}</span><b>{r(Math.abs(v))}</b><small>{v > 0 ? 'gets back' : 'owes'}</small>
          </div>
        ))}
      </div>
      <ul className="list mock-list">
        {TRIP.slice(0, 4).map((e) => (
          <li key={e.d}>
            <div className="xrow">
              <KindBadge description={e.d} />
              <div className="grow">
                <div className="xtitle">{e.d}</div>
                <div className="xsub">{e.when} · {e.who} paid</div>
              </div>
              <div className="xamt">{r(e.amt)}</div>
            </div>
          </li>
        ))}
      </ul>
    </Phone>
  );
}

function SettleMock() {
  return (
    <Phone title="Settle up" tilt="left">
      <p className="mock-note">3 payments clear the whole trip</p>
      <ul className="list mock-list">
        {PEOPLE.filter(([, v]) => v < 0).map(([n, v]) => (
          <li key={n}>
            <div className="xrow">
              <KindBadge description="" payment />
              <div className="grow">
                <div className="xtitle">{n} → You</div>
                <div className="xsub">{r(-v)}</div>
              </div>
              <span className="mock-btn">Pay by UPI</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="mock-qr"><Icon name="qr" size={44} /><span>Scan to pay with any UPI app</span></div>
    </Phone>
  );
}

function AddMock() {
  const field = (label: string, value: string, extra = '') => (
    <div className={`mock-field ${extra}`}><small>{label}</small><span>{value}</span></div>
  );
  return (
    <Phone title="Add expense">
      <div className="mock-form">
        <div className="mock-desc">
          <KindBadge description="Beach shack dinner" />
          {field('Description', 'Beach shack dinner')}
        </div>
        {field('Amount', '₹3,200.00', 'big')}
        <div className="mock-two">{field('Date', 'Sat, 12 Dec')}{field('Time', '21:40')}</div>
        {field('Paid by', 'Priya ▾')}
        <div className="mock-seg"><span className="on">Split equally</span><span>Exact amounts</span></div>
        <div className="mock-people">
          {['You', 'Priya', 'Meera', 'Arjun'].map((n) => (
            <span key={n}><Icon name="check" size={12} />{n}</span>
          ))}
        </div>
        <p className="mock-each">₹800.00 each</p>
        <div className="mock-bills">
          <span className="mock-thumb"><Icon name="receipt" size={22} /></span>
          <span className="mock-link"><Icon name="camera" size={14} />Take photo</span>
          <span className="mock-link"><Icon name="photo" size={14} />Choose photo</span>
        </div>
        <span className="mock-btn mock-save">Save</span>
      </div>
    </Phone>
  );
}

function LogMock() {
  const rows: [IconName, string, string][] = [
    ['plus', 'add', 'Priya added “Beach shack dinner” · ₹3,200.00'],
    ['edit', 'edit', 'Arjun changed “Cab to Baga” from ₹800.00 to ₹850.00'],
    ['trash', 'del', 'Meera deleted “Snacks” · ₹240.00'],
  ];
  return (
    <Phone title="Change log" tilt="right">
      <ul className="list mock-list">
        {rows.map(([icon, tone, text]) => (
          <li key={text} className="lrow">
            <span className={`ldot ${tone}`}><Icon name={icon} size={14} /></span>
            <div className="grow small-text">{text}<div className="muted">Sun 19:02</div></div>
          </li>
        ))}
      </ul>
      <div className="mock-undo"><Icon name="undo" size={14} /> Undo this edit</div>
    </Phone>
  );
}

const STEPS: [IconName, string, string][] = [
  ['users', 'Make a group', 'Name it, then invite friends with a link or a QR code.'],
  ['receipt', 'Add expenses as you go', 'Who paid, how much, and who shares it. Snap the bill if you like.'],
  ['check', 'Settle up', 'SplitEzy works out the fewest payments. Pay by UPI in one tap, or nudge on WhatsApp.'],
];

const FEATURES: [IconName, string, string, string][] = [
  ['swap', '#0d9488', 'Fewest payments', 'Five friends, twenty bills: still only a handful of payments to clear it all.'],
  ['receipt', '#ea580c', 'Equal or exact splits', 'Split evenly between some or all, or enter exact amounts. Accurate to the paisa.'],
  ['camera', '#7c3aed', 'Bill photos', 'Take a photo or pick one: up to three bills on every expense.'],
  ['qr', '#2563eb', 'UPI built in', 'Add your UPI ID once; friends pay you from a link or QR code.'],
  ['undo', '#ca8a04', 'Nothing gets lost', 'Every add, edit and delete is logged. Undo an edit or bring back a deleted expense.'],
  ['file', '#db2777', 'PDF reports', 'A colourful trip summary to share with the group.'],
  ['plane', '#0891b2', 'Any currency', 'Rupees by default; pick dollars, euros and more for trips abroad.'],
  ['lock', '#16a34a', 'Private', 'Sign in with Google. Friends see your name, never your email.'],
  ['device', '#e11d48', 'Phone and desktop', 'Works in any browser. Add it to your home screen like an app.'],
];

export default function LandingMore({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="desk-only">
      <section className="lsec">
        <h2>How it works</h2>
        <ol className="steps">
          {STEPS.map(([icon, t, s], i) => (
            <li key={t}>
              <span className="step-n">{i + 1}</span>
              <Icon name={icon} size={26} />
              <b>{t}</b>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="lsec split">
        <AddMock />
        <div>
          <h2>Add an expense in seconds</h2>
          <p>Type what it was and how much, pick who paid, and SplitEzy splits it. It even picks a matching icon.</p>
          <ul className="ticks">
            <li><Icon name="check" size={18} />Split equally between everyone or just a few</li>
            <li><Icon name="check" size={18} />Or enter exact amounts for each person</li>
            <li><Icon name="check" size={18} />Snap the bill with your camera, right there</li>
          </ul>
        </div>
      </section>

      <section className="lsec split flip">
        <SettleMock />
        <div>
          <h2>Settle up without the maths</h2>
          <p>SplitEzy nets out who owes whom across every expense, then suggests the fewest payments to square up.</p>
          <ul className="ticks">
            <li><Icon name="check" size={18} />Pay by UPI from a link or QR code</li>
            <li><Icon name="check" size={18} />Remind friends on WhatsApp in one tap</li>
            <li><Icon name="check" size={18} />Record cash payments too</li>
          </ul>
        </div>
      </section>

      <section className="lsec split">
        <LogMock />
        <div>
          <h2>Every change, on the record</h2>
          <p>Everyone in the group sees the same numbers, and who changed what, and when.</p>
          <ul className="ticks">
            <li><Icon name="check" size={18} />A log of every add, edit and delete</li>
            <li><Icon name="check" size={18} />Undo an edit, or bring a deleted expense back</li>
            <li><Icon name="check" size={18} />Only the person who added it, or the admin, can change it</li>
          </ul>
        </div>
      </section>

      <section className="lsec">
        <h2>Everything a shared trip, flat or dinner needs</h2>
        <ul className="fgrid">
          {FEATURES.map(([icon, color, t, s]) => (
            <li key={t}>
              <span className="kind" style={{ '--k': color } as CSSProperties}><Icon name={icon} size={20} /></span>
              <div><b>{t}</b><span>{s}</span></div>
            </li>
          ))}
        </ul>
      </section>

      <section className="lsec cta">
        <h2>Ready for your next trip?</h2>
        <p className="muted">Free to use, no ads, nothing to install. Takes a minute to set up.</p>
        <button className="primary big" onClick={onSignIn}>Sign in with Google</button>
      </section>
    </div>
  );
}
