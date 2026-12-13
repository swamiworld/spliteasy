import { useEffect, useState } from 'react';
import { deleteFeedback, setFeedbackStatus, usageSince, watchFeedback, Feedback, Usage } from './data';
import { fmt } from './money';
import { fmtDateTime } from './dates';

const DAY = 86_400_000;
const PERIODS = [
  { key: 'all', label: 'All time', ms: 0 },
  { key: 'd1', label: 'Last day', ms: DAY },
  { key: 'd7', label: '7 days', ms: 7 * DAY },
  { key: 'd30', label: '30 days', ms: 30 * DAY },
] as const;

/** Operator page: usage numbers and feedback. Firestore rules only let the operator run these queries. */
export default function Admin() {
  const [usage, setUsage] = useState<Record<string, Usage | Error>>({});
  const [loadedAt, setLoadedAt] = useState(0);
  const [fb, setFb] = useState<Feedback[] | null>(null);
  const [fbErr, setFbErr] = useState('');
  const [showDone, setShowDone] = useState(false);

  async function load() {
    setUsage({});
    const now = Date.now();
    const pairs = await Promise.all(PERIODS.map(async (p) =>
      [p.key, await usageSince(p.ms ? now - p.ms : 0).catch((e: Error) => e)] as const));
    setUsage(Object.fromEntries(pairs));
    setLoadedAt(now);
  }
  useEffect(() => { load(); }, []);
  useEffect(() => watchFeedback(setFb, (e) => setFbErr(e.message)), []);

  const cell = (k: string, f: (u: Usage) => string) => {
    const u = usage[k];
    return u === undefined ? '…' : u instanceof Error ? '—' : f(u);
  };
  const errors = PERIODS.map((p) => usage[p.key]).filter((u): u is Error => u instanceof Error);
  const rows: [string, string, (u: Usage) => string][] = [
    ['Users', 'Total accounts; for a period, those who opened the app', (u) => u.users.toLocaleString('en-IN')],
    ['Groups', 'Total groups; for a period, those with expenses added, edited or deleted', (u) => u.groups.toLocaleString('en-IN')],
    ['Expense records', 'Expenses added (not settle-up payments)', (u) => u.expenses.toLocaleString('en-IN')],
    ['Expense amount', 'Total of those expenses, all currencies added together (mostly rupees)', (u) => fmt(u.amount)],
  ];
  const open = fb?.filter((f) => f.status !== 'done') ?? [];
  const list = showDone ? fb ?? [] : open;

  return (
    <main className="admin">
      <div className="between"><h2>Usage</h2><button onClick={load}>↻ Refresh</button></div>
      <div className="list tablewrap">
        <table className="bal">
          <thead><tr><th></th>{PERIODS.map((p) => <th key={p.key}>{p.label}</th>)}</tr></thead>
          <tbody>
            {rows.map(([label, help, f]) => (
              <tr key={label}>
                <td><b>{label}</b><small>{help}</small></td>
                {PERIODS.map((p) => <td key={p.key}>{cell(p.key, f)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {loadedAt > 0 && <p className="muted small-text">As of {fmtDateTime(loadedAt)}. Users and groups are counted from when usage tracking started (Dec 2026), as people open the app.</p>}
      {errors.length > 0 && (
        <p className="err small-text">
          Some numbers could not load: {errors[0].message}
          {/https:\/\/\S+/.test(errors[0].message) && ' (open the link once to create the missing index, then refresh in a few minutes)'}
        </p>
      )}

      <div className="between">
        <h2>Feedback {open.length > 0 && <span className="badge">{open.length} new</span>}</h2>
        <label className="check"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show done</label>
      </div>
      {fbErr && <p className="err">{fbErr}</p>}
      {fb === null && !fbErr && <p className="muted">Loading…</p>}
      {fb && list.length === 0 && <p className="muted">{showDone ? 'No feedback yet.' : 'Nothing new.'}</p>}
      <ul className="list">
        {list.map((f) => (
          <li key={f.id} className={f.status === 'done' ? 'done' : ''}>
            <div className="between">
              <b>{f.kind === 'problem' ? '🐞 Problem' : f.kind === 'suggestion' ? '💡 Suggestion' : '💬 Other'}</b>
              <span className="muted small-text">{fmtDateTime(f.at)}</span>
            </div>
            <p className="fb-msg">{f.message}</p>
            <div className="between small-text">
              <span className="muted">
                {f.name}{f.contact && <> · <a href={`mailto:${f.contact}?subject=${encodeURIComponent('Your SplitEzy feedback')}`}>{f.contact}</a></>}
                {f.page && <> · on {f.page}</>}
              </span>
              <span className="row tight">
                <button className="link" onClick={() => setFeedbackStatus(f.id, f.status === 'done' ? 'new' : 'done')}>{f.status === 'done' ? 'Mark new' : '✓ Done'}</button>
                <button className="link danger" onClick={() => confirm('Delete this feedback for good?') && deleteFeedback(f.id)}>Delete</button>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
