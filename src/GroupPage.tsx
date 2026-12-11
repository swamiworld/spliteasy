import { useEffect, useMemo, useState } from 'react';
import { APP } from './appConfig';
import type { User } from 'firebase/auth';
import { deleteExpense, fetchLog, leaveGroup, loadBill, renameMe, resetInvite, watchExpenses, watchGroup, watchLog, Group } from './data';
import { Expense, memberStats, netBalances, simplify, totalSpent } from './balances';
import { describe, LogEntry } from './changes';
import { fmt } from './money';
import { fmtDate, fmtDateTime, toISODate } from './dates';
import ExpenseForm from './ExpenseForm';

type Tab = 'summary' | 'expenses';
type FormState = null | { kind: 'expense' | 'settlement'; existing?: Expense };

export default function GroupPage({ id, user }: { id: string; user: User }) {
  const [group, setGroup] = useState<Group | null | undefined>(undefined);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [form, setForm] = useState<FormState>(null);
  const [tab, setTab] = useState<Tab>('summary');
  const [showAllLog, setShowAllLog] = useState(false);
  const [viewing, setViewing] = useState<Expense | null>(null);

  useEffect(() => watchGroup(id, setGroup), [id]);
  useEffect(() => watchExpenses(id, setExpenses), [id]);
  // Each log entry is a billed read, so only fetch them all when asked.
  useEffect(() => watchLog(id, showAllLog ? 100 : 6, setLog), [id, showAllLog]);

  // Groups made before invite tokens existed get one the first time a member opens them.
  const isMember = !!group && group.memberIds.includes(user.uid);
  useEffect(() => {
    if (group && isMember && !group.inviteToken) resetInvite(group).catch(() => {});
  }, [group, isMember]);

  // Current members, plus anyone who has left but still appears in the group's entries.
  const people = useMemo(() => {
    if (!group) return [];
    const seen = new Set(group.memberIds);
    for (const e of expenses) for (const u of [e.paidBy, ...Object.keys(e.splits)]) seen.add(u);
    return [...seen];
  }, [expenses, group]);
  const net = useMemo(() => netBalances(expenses, people), [expenses, people]);
  const transfers = useMemo(() => simplify(net), [net]);
  const stats = useMemo(() => memberStats(expenses, people), [expenses, people]);
  const total = useMemo(() => totalSpent(expenses), [expenses]);

  if (group === undefined) return <main><p className="muted">Loading…</p></main>;
  if (group === null || !group.memberIds.includes(user.uid))
    return <main><p className="err">Group not found, or you are not a member.</p><a href="#/">Back</a></main>;

  const myName = group.members[user.uid]?.name ?? user.displayName ?? 'Someone';
  const name = (u: string) => {
    if (u === user.uid) return 'You';
    const m = group.members[u];
    return m ? (m.left ? `${m.name} (left)` : m.name) : 'Unknown';
  };
  const invite = group.inviteToken ? `${location.origin}${location.pathname}#/i/${group.inviteToken}` : '';

  async function shareInvite() {
    if (!invite) return alert('The invite link is being set up. Try again in a moment.');
    const text = `Join “${group!.name}” on ${APP.name} to split expenses:`;
    if (navigator.share) {
      try { await navigator.share({ title: group!.name, text, url: invite }); return; } catch (e: any) { if (e.name === 'AbortError') return; }
    }
    navigator.clipboard.writeText(invite).then(() => alert('Invite link copied'), () => prompt('Copy this invite link:', invite));
  }
  async function newLink() {
    if (!confirm('Create a new invite link? The old link stops working, so people who have it but have not joined yet will need the new one.')) return;
    try { await resetInvite(group!); alert('New invite link created. Use “Invite people” to share it.'); } catch (e: any) { alert(e.message); }
  }
  async function leave() {
    const mine = net[user.uid] ?? 0;
    if (mine !== 0)
      return alert(`You can leave once you are settled up. You currently ${mine > 0 ? 'get back' : 'owe'} ${fmt(Math.abs(mine))}.`);
    const last = group!.memberIds.length === 1;
    const msg = last
      ? `You are the only member. Leaving deletes “${group!.name}” and all its expenses, bills and history for good. Continue?`
      : `Leave “${group!.name}”? Your past entries stay, and you will need a new invite to come back.`;
    if (!confirm(msg)) return;
    try { await leaveGroup(group!, user.uid); location.hash = '#/'; } catch (e: any) { alert(e.message); }
  }

  async function editName() {
    const n = prompt('Your name in this group:', myName)?.trim();
    if (!n || n === myName) return;
    try { await renameMe(id, user.uid, n.slice(0, 40)); } catch (e: any) { alert(e.message); }
  }
  function remove(e: Expense) {
    if (confirm(`Delete “${e.description}” (${fmt(e.amount)})? This is recorded in the change log.`))
      deleteExpense(id, e, { uid: user.uid, name: myName }).catch((err) => alert(err.message));
  }
  const onEdit = (e: Expense) => setForm({ kind: e.type, existing: e });

  return (
    <main>
      <a href="#/">← Groups</a>
      <h2>{group.name}</h2>
      <div className="row tight">
        <button className="link" onClick={shareInvite}>Invite people</button>
        <button className="link" onClick={newLink}>Reset invite link</button>
        <button className="link" onClick={editName}>Edit my name ({myName})</button>
        <button className="link danger" onClick={leave}>Leave group</button>
      </div>

      <div className="tabs">
        <button className={tab === 'summary' ? 'active' : ''} onClick={() => setTab('summary')}>Summary</button>
        <button className={tab === 'expenses' ? 'active' : ''} onClick={() => setTab('expenses')}>Expenses ({expenses.length})</button>
      </div>

      <div className="row">
        <button className="primary" onClick={() => setForm({ kind: 'expense' })}>Add expense</button>
        <button onClick={() => setForm({ kind: 'settlement' })}>Settle up</button>
      </div>

      {tab === 'summary' ? (
        <>
          <h3>Balances <span className="muted">(total {fmt(total)})</span></h3>
          <div className="list tablewrap">
            <table className="bal">
              <thead>
                <tr><th>User</th><th>Amount spent</th><th>His share</th><th>Balance</th></tr>
              </thead>
              <tbody>
                {people.map((m) => (
                  <tr key={m}>
                    <td>{name(m)}</td>
                    <td>{fmt(stats[m]?.spent ?? 0)}</td>
                    <td>{fmt(stats[m]?.share ?? 0)}</td>
                    <td className={net[m] > 0 ? 'pos' : net[m] < 0 ? 'neg' : 'muted'}>
                      {net[m] === 0 ? 'settled up' : <>{fmt(Math.abs(net[m]))}<small>{net[m] > 0 ? 'gets back' : 'owes'}</small></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {transfers.length > 0 && (
            <>
              <h3>Suggested payments</h3>
              <ul className="list">
                {transfers.map((t, i) => (
                  <li key={i}>{name(t.from)} {t.from === user.uid ? 'pay' : 'pays'} {name(t.to)} <b>{fmt(t.amount)}</b></li>
                ))}
              </ul>
            </>
          )}

          <h3>Recent transactions</h3>
          {expenses.length === 0 && <p className="muted">Nothing yet.</p>}
          <ExpenseList items={expenses.slice(0, 5)} name={name} onEdit={onEdit} onDelete={remove} onBills={setViewing} />
          {expenses.length > 5 && <button className="link" onClick={() => setTab('expenses')}>View all {expenses.length} →</button>}

          <h3>Change log</h3>
          {log.length === 0 && <p className="muted">No activity recorded yet.</p>}
          <ul className="list">
            {(showAllLog ? log : log.slice(0, 5)).map((l) => (
              <li key={l.id}>
                {describe(l, name)}
                <div className="muted small-text">{fmtDateTime(l.at)}</div>
              </li>
            ))}
          </ul>
          {(showAllLog || log.length > 5) && (
            <button className="link" onClick={() => setShowAllLog(!showAllLog)}>{showAllLog ? 'Show less' : 'Show more (up to 100)'}</button>
          )}
        </>
      ) : (
        <ExpensesTab group={group} expenses={expenses} name={name} onEdit={onEdit} onDelete={remove} onBills={setViewing} />
      )}

      {viewing && <BillViewer gid={id} expense={viewing} onClose={() => setViewing(null)} />}

      {form && (
        <ExpenseForm
          key={form.existing?.id ?? form.kind}
          group={group} user={user} kind={form.kind} transfers={transfers}
          existing={form.existing} onClose={() => setForm(null)}
        />
      )}
    </main>
  );
}

interface ListProps {
  items: Expense[];
  name: (u: string) => string;
  onEdit: (e: Expense) => void;
  onDelete: (e: Expense) => void;
  onBills: (e: Expense) => void;
}

function BillViewer({ gid, expense, onClose }: { gid: string; expense: Expense; onClose: () => void }) {
  const [imgs, setImgs] = useState<(string | null)[] | null>(null);
  useEffect(() => {
    Promise.all((expense.billIds ?? []).map((b) => loadBill(gid, b).catch(() => null))).then(setImgs);
  }, [gid, expense]);
  return (
    <div className="modal" onClick={onClose}><div className="card" onClick={(e) => e.stopPropagation()}>
      <div className="between"><h3>Bills · {expense.description}</h3><button onClick={onClose}>Close</button></div>
      {imgs === null && <p className="muted">Loading…</p>}
      {imgs?.map((src, i) => (src ? <img key={i} className="bill" src={src} alt={`Bill ${i + 1}`} /> : <p key={i} className="err">Bill {i + 1} could not be loaded.</p>))}
    </div></div>
  );
}

function ExpenseList({ items, name, onEdit, onDelete, onBills }: ListProps) {
  return (
    <ul className="list">
      {items.map((e) => (
        <li key={e.id} className="between">
          <span>
            {e.type === 'settlement' ? '💸 ' : ''}{e.description || 'Expense'}
            <span className="muted"> · {fmtDate(e.date)} · {name(e.paidBy)} paid</span>
          </span>
          <span className="nowrap">
            {fmt(e.amount)}{' '}
            {!!e.billIds?.length && <button className="link" aria-label="View bills" onClick={() => onBills(e)}>📎{e.billIds.length}</button>}
            <button className="link" aria-label="Edit" onClick={() => onEdit(e)}>✎</button>
            <button className="link" aria-label="Delete" onClick={() => onDelete(e)}>✕</button>
          </span>
        </li>
      ))}
    </ul>
  );
}

function ExpensesTab({ group, expenses, name, onEdit, onDelete, onBills }: { group: Group; expenses: Expense[] } & Omit<ListProps, 'items'>) {
  const [text, setText] = useState('');
  const [payer, setPayer] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const filtered = useMemo(() => {
    const t = text.trim().toLowerCase();
    return expenses.filter((e) => {
      const d = toISODate(e.date);
      return (!t || e.description.toLowerCase().includes(t))
        && (!payer || e.paidBy === payer)
        && (!from || d >= from)
        && (!to || d <= to);
    });
  }, [expenses, text, payer, from, to]);

  const total = filtered.filter((e) => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
  const active = text || payer || from || to;
  const [withBills, setWithBills] = useState(false);
  const [withHistory, setWithHistory] = useState(false);
  const [perPage, setPerPage] = useState<1 | 2 | 4>(4);
  const [pdfBusy, setPdfBusy] = useState(false);
  const anyBills = filtered.some((e) => e.billIds?.length);

  async function exportPdf() {
    setPdfBusy(true);
    try {
      const { downloadPdf } = await import('./pdf');
      await downloadPdf({
        group, allExpenses: expenses, expenses: filtered, includeBills: withBills && anyBills, billsPerPage: perPage,
        history: withHistory ? await fetchLog(group.id, 100) : undefined, getBill: (b) => loadBill(group.id, b).catch(() => null),
        filters: [
          text && `description contains “${text.trim()}”`,
          payer && `paid by ${group.members[payer]?.name ?? 'Unknown'}`,
          from && `from ${from}`,
          to && `to ${to}`,
        ].filter((x): x is string => !!x),
      });
    } catch (e: any) { alert(`Could not create the PDF: ${e.message}`); }
    setPdfBusy(false);
  }

  return (
    <>
      <div className="filters">
        <input placeholder="Search description" value={text} onChange={(e) => setText(e.target.value)} />
        <select value={payer} onChange={(e) => setPayer(e.target.value)}>
          <option value="">Paid by: anyone</option>
          {group.memberIds.map((u) => <option key={u} value={u}>{name(u)}</option>)}
        </select>
        <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      </div>
      <div className="between">
        <span className="muted">{filtered.length} of {expenses.length} · spent {fmt(total)}</span>
        {active && <button className="link" onClick={() => { setText(''); setPayer(''); setFrom(''); setTo(''); }}>Clear filters</button>}
      </div>
      <div className="row tight">
        <button disabled={pdfBusy || filtered.length === 0} onClick={exportPdf}>{pdfBusy ? 'Preparing PDF…' : '⬇ Download PDF'}</button>
      </div>
      <div className="row tight options">
        <label className="check"><input type="checkbox" checked={withHistory} onChange={(e) => setWithHistory(e.target.checked)} /> Include change history</label>
        {anyBills && (
          <label className="check"><input type="checkbox" checked={withBills} onChange={(e) => setWithBills(e.target.checked)} /> Include bills</label>
        )}
        {anyBills && withBills && (
          <label className="check">per page
            <select value={perPage} onChange={(e) => setPerPage(Number(e.target.value) as 1 | 2 | 4)}>
              <option value={1}>1</option><option value={2}>2</option><option value={4}>4</option>
            </select>
          </label>
        )}
      </div>
      {filtered.length === 0 && <p className="muted">No matching entries.</p>}
      <ExpenseList items={filtered} name={name} onEdit={onEdit} onDelete={onDelete} onBills={onBills} />
    </>
  );
}
