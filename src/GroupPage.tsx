import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { APP } from './appConfig';
import type { User } from 'firebase/auth';
import { adminOf, canChange, deleteExpense, restoreDeleted, revertEdit, fetchLog, leaveGroup, loadBill, renameMe, resetInvite, setGroupCurrency, setHidden, watchExpenses, watchGroup, watchHidden, watchLog, Group } from './data';
import Modal from './Modal';
import { InviteQrModal, SettleCard, UpiModal } from './Settle';
import type { Transfer } from './balances';
import { markVisited } from './recent';
import { Expense, memberStats, netBalances, simplify, totalSpent } from './balances';
import { describe, sameSnap, snap, LogEntry, LogKind } from './changes';
import { CURRENCIES, fmt, Currency } from './money';
import { fmtDateTime, fmtWhen, toISODate } from './dates';
import Icon, { IconName } from './Icon';
import ExpenseForm from './ExpenseForm';
import { categorize, PAYMENT } from './category';

type Tab = 'summary' | 'expenses';
type FormState = null | { kind: 'expense' | 'settlement'; existing?: Expense; preset?: Transfer };

export default function GroupPage({ id, user }: { id: string; user: User }) {
  const [group, setGroup] = useState<Group | null | undefined>(undefined);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [form, setForm] = useState<FormState>(null);
  const [tab, setTab] = useState<Tab>('summary');
  const [showAllLog, setShowAllLog] = useState(false);
  const [logFilter, setLogFilter] = useState<LogKind | 'all'>('amount');
  const [showInfo, setShowInfo] = useState(false);
  const [popup, setPopup] = useState<null | 'qr' | 'upi' | 'currency'>(null);
  const [viewing, setViewing] = useState<Expense | null>(null);

  const [hidden, setHiddenIds] = useState<string[]>([]);
  useEffect(() => watchGroup(id, setGroup), [id]);
  useEffect(() => watchHidden(user.uid, setHiddenIds), [user.uid]);
  useEffect(() => watchExpenses(id, setExpenses), [id]);
  // Each log entry is a billed read, so only fetch them all when asked.
  useEffect(() => watchLog(id, showAllLog ? 100 : 6, logFilter === 'all' ? undefined : logFilter, setLog), [id, showAllLog, logFilter]);

  // Groups made before invite tokens existed get one the first time a member opens them.
  const isMember = !!group && group.memberIds.includes(user.uid);
  useEffect(() => { if (isMember) markVisited(id); }, [id, isMember]);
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
  const cur = group.currency;
  const m = (minor: number) => fmt(minor, cur);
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
  const isHidden = hidden.includes(id);
  async function toggleHidden() {
    try {
      await setHidden(user.uid, id, !isHidden);
      if (!isHidden) location.hash = '#/';
    } catch (e: any) { alert(e.message); }
  }
  async function leave() {
    const mine = net[user.uid] ?? 0;
    if (mine !== 0)
      return alert(`You can leave once you are settled up. You currently ${mine > 0 ? 'get back' : 'owe'} ${m(Math.abs(mine))}.`);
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
    if (confirm(`Delete “${e.description}” (${m(e.amount)})? This is recorded in the change log.`))
      deleteExpense(id, e, { uid: user.uid, name: myName }).catch((err) => alert(err.message));
  }
  const onEdit = (e: Expense) => setForm({ kind: e.type, existing: e });
  const admin = adminOf(group);
  const canEdit = (e: Expense) => canChange(group, e, user.uid);
  // Restore a deleted expense, or undo an edit, from the change log: the group admin, or whoever made the change.
  const people_ok = (s: { paidBy: string; splits: Record<string, number> }) =>
    [s.paidBy, ...Object.keys(s.splits)].every((u) => group!.memberIds.includes(u));
  const actor = { uid: user.uid, name: myName };
  function undoFor(l: LogEntry) {
    if (!(admin === user.uid || l.by === user.uid) || !l.before) return null;
    const current = expenses.find((e) => e.id === l.expenseId);
    if (l.action === 'delete') {
      if (current) return null; // already restored
      if (!people_ok(l.before)) return <span className="muted">can't restore: someone in it has left</span>;
      return (
        <button className="link" onClick={() => {
          const lostBills = l.before!.billIds?.length ? ' Its bill photos were deleted with it and cannot be brought back.' : '';
          if (confirm(`Restore “${l.before!.description}” (${m(l.before!.amount)}) as it was before it was deleted?${lostBills}`))
            restoreDeleted(id, l, actor).catch((e) => alert(e.message));
        }}><Icon name="undo" size={14} /> Restore</button>
      );
    }
    if (l.action === 'edit' && l.after && current && canChange(group!, current, user.uid)) {
      // Only while this edit is still the latest change, so later edits are never silently lost.
      if (!sameSnap(snap(current), l.after)) return null;
      if (!people_ok(l.before)) return <span className="muted">can't undo: someone in it has left</span>;
      return (
        <button className="link" onClick={() => {
          if (confirm(`Undo this edit to “${current.description}”? It goes back to ${m(l.before!.amount)}, paid by ${name(l.before!.paidBy)}, with the earlier split.`))
            revertEdit(id, l, current, actor).catch((e) => alert(e.message));
        }}><Icon name="undo" size={14} /> Undo this edit</button>
      );
    }
    return null;
  }
  const listProps = { name, cur, onEdit, onDelete: remove, onBills: setViewing, canEdit, adminName: admin ? name(admin) : 'the admin' };

  return (
    <main>
      <a href="#/" className="back"><Icon name="back" size={18} />All groups</a>
      <div className="group-head">
        <h2>
          {group.name}{' '}
          <button className={`info ${showInfo ? 'on' : ''}`} aria-label="Group details" title="Group details" onClick={() => setShowInfo(!showInfo)}>i</button>
        </h2>
        <div className="head-actions">
          <button className="primary" onClick={() => setForm({ kind: 'expense' })}>Add expense</button>
          <button onClick={() => setForm({ kind: 'settlement' })}>Settle up</button>
          <MoreMenu items={[
            { icon: '👥', label: 'Invite people', onClick: shareInvite },
            { icon: '🔳', label: 'Invite with QR code', onClick: () => setPopup('qr') },
            { icon: '🔗', label: 'Reset invite link', onClick: newLink },
            ...(admin === user.uid ? [{ icon: '💱', label: `Group currency (${cur})`, onClick: () => setPopup('currency') }] : []),
            { icon: '💳', label: group.members[user.uid]?.upi ? `My UPI ID (${group.members[user.uid].upi})` : 'Add my UPI ID', onClick: () => setPopup('upi') },
            { icon: '✏️', label: `Edit my name (${myName})`, onClick: editName },
            { icon: isHidden ? '👁️' : '🙈', label: isHidden ? 'Show in my list' : 'Hide from my list', onClick: toggleHidden },
            { icon: '🚪', label: 'Leave group', onClick: leave, danger: true },
          ]} />
        </div>
      </div>
      {showInfo && (
        <div className="infobox small-text">
          <div>Created {group.createdBy ? <>by <b>{name(group.createdBy)}</b> </> : ''}{group.createdAt ? <>on {fmtDateTime(group.createdAt)}</> : ''}{!group.createdBy && !group.createdAt ? 'before details were recorded' : ''}</div>
          <div>Admin: <b>{admin ? name(admin) : '—'}</b>. The admin can edit or delete anyone's entries; everyone else only their own.</div>
          <div>{group.memberIds.length} {group.memberIds.length === 1 ? 'member' : 'members'}: {group.memberIds.map(name).join(', ')}</div>
          <div>Currency: <b>{CURRENCIES[cur].name} ({cur})</b>{admin !== user.uid ? '. The admin can change it.' : ''}</div>
        </div>
      )}
      {group.memberIds.length === 1 && (
        <div className="notice between">
          <span>Only you are in this group so far.</span>
          <span className="row tight">
            <button className="primary" onClick={shareInvite}>👥 Invite people</button>
            <button onClick={() => setPopup('qr')}>🔳 QR code</button>
          </span>
        </div>
      )}

      <div className="tabs">
        <button className={tab === 'summary' ? 'active' : ''} onClick={() => setTab('summary')}>Summary</button>
        <button className={tab === 'expenses' ? 'active' : ''} onClick={() => setTab('expenses')}>Expenses ({expenses.length})</button>
      </div>

      {tab === 'summary' ? (
        <>
          <h3>Balances <span className="muted">(total {m(total)})</span></h3>
          <div className="list tablewrap">
            <table className="bal">
              <thead>
                <tr><th>User</th><th>Amount spent</th><th>User share</th><th>Balance</th></tr>
              </thead>
              <tbody>
                {people.map((m) => (
                  <tr key={m}>
                    <td>{name(m)}</td>
                    <td>{fmt(stats[m]?.spent ?? 0, cur)}</td>
                    <td>{fmt(stats[m]?.share ?? 0, cur)}</td>
                    <td className={net[m] > 0 ? 'pos' : net[m] < 0 ? 'neg' : 'muted'}>
                      {net[m] === 0 ? 'settled up' : <>{fmt(Math.abs(net[m]), cur)}<small>{net[m] > 0 ? 'gets back' : 'owes'}</small></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <SettleCard group={group} transfers={transfers} user={user} myName={myName} name={name}
            onRecord={(t) => setForm({ kind: 'settlement', preset: t })} />

          <h3>Recent transactions</h3>
          {expenses.length === 0 && <p className="muted">Nothing yet.</p>}
          <ExpenseList items={expenses.slice(0, 5)} {...listProps} />
          {expenses.length > 5 && <button className="link" onClick={() => setTab('expenses')}>View all {expenses.length} →</button>}

          <div className="between log-head">
            <h3>Change log</h3>
            <div className="seg" role="group" aria-label="Filter change log">
              {([['amount', 'Amount updates only'], ['split', 'Split updates only'], ['all', 'All']] as const).map(([k, label]) => (
                <button key={k} className={logFilter === k ? 'on' : ''} onClick={() => { setLogFilter(k); setShowAllLog(false); }}>{label}</button>
              ))}
            </div>
          </div>
          {log.length === 0 && (
            <p className="muted">
              {logFilter === 'all' ? 'No activity recorded yet.' : `No ${logFilter === 'amount' ? 'amount' : 'split'} changes recorded yet.`}
              {logFilter !== 'all' && <> Choose <b>All</b> to see additions and deletions.</>}
            </p>
          )}
          <ul className="list">
            {(showAllLog ? log : log.slice(0, 5)).map((l) => {
              const [icon, tone]: [IconName, string] = l.action === 'add' ? ['plus', 'add'] : l.action === 'delete' ? ['trash', 'del']
                : l.action === 'restore' || l.revertOf ? ['undo', 'add'] : ['edit', 'edit'];
              return (
                <li key={l.id} className="lrow">
                  <span className={`ldot ${tone}`}><Icon name={icon} size={14} /></span>
                  <div className="grow">
                    <div>{describe(l, name, cur)}</div>
                    <div className="between small-text">
                      <span className="muted">{fmtDateTime(l.at)}</span>
                      {undoFor(l)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {(showAllLog || log.length > 5) && (
            <button className="link" onClick={() => setShowAllLog(!showAllLog)}>{showAllLog ? 'Show less' : 'Show more (up to 100)'}</button>
          )}
        </>
      ) : (
        <ExpensesTab group={group} expenses={expenses} {...listProps} />
      )}

      {popup === 'qr' && <InviteQrModal group={group} link={invite} onClose={() => setPopup(null)} />}
      {popup === 'upi' && <UpiModal user={user} onClose={() => setPopup(null)} />}
      {popup === 'currency' && <CurrencyModal group={group} onClose={() => setPopup(null)} />}
      {viewing && <BillViewer gid={id} expense={viewing} onClose={() => setViewing(null)} />}

      {form && (
        <ExpenseForm
          key={form.existing?.id ?? form.kind + (form.preset?.to ?? '')}
          group={group} user={user} kind={form.kind} transfers={transfers}
          existing={form.existing} preset={form.preset} onClose={() => setForm(null)}
        />
      )}
    </main>
  );
}

interface ListProps {
  items: Expense[];
  name: (u: string) => string;
  cur: Currency;
  onEdit: (e: Expense) => void;
  onDelete: (e: Expense) => void;
  onBills: (e: Expense) => void;
  canEdit: (e: Expense) => boolean;
  adminName: string;
}

function BillViewer({ gid, expense, onClose }: { gid: string; expense: Expense; onClose: () => void }) {
  const [imgs, setImgs] = useState<(string | null)[] | null>(null);
  useEffect(() => {
    Promise.all((expense.billIds ?? []).map((b) => loadBill(gid, b).catch(() => null))).then(setImgs);
  }, [gid, expense]);
  return (
    <Modal title={`Bills · ${expense.description}`} onClose={onClose} closeOnBackdrop>
      {imgs === null && <p className="muted">Loading…</p>}
      {imgs?.map((src, i) => (src ? <img key={i} className="bill" src={src} alt={`Bill ${i + 1}`} /> : <p key={i} className="err">Bill {i + 1} could not be loaded.</p>))}
      <div className="row"><button onClick={onClose}>Close</button></div>
    </Modal>
  );
}

/** Round coloured icon showing what an expense was for (or ⇄ for a payment). */
export function KindBadge({ description, payment }: { description: string; payment?: boolean }) {
  const c = payment ? PAYMENT : categorize(description);
  return <span className="kind" style={{ '--k': c.color } as CSSProperties}><Icon name={c.icon} size={18} /></span>;
}

function ExpenseList({ items, name, cur, onEdit, onDelete, onBills, canEdit, adminName }: ListProps) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul className="list">
      {items.map((e) => {
        const pay = e.type === 'settlement';
        return (
          <li key={e.id}>
            <div className="xrow">
              <KindBadge description={e.description} payment={pay} />
              <div className="grow">
                <div className="xtitle">{e.description || 'Expense'}</div>
                <div className="xsub">
                  {fmtWhen(e)} · {pay ? `${name(e.paidBy)} → ${name(Object.keys(e.splits)[0])}` : `${name(e.paidBy)} paid`}
                </div>
              </div>
              <div className="xside">
                <div className={`xamt ${pay ? 'pos' : ''}`}>{fmt(e.amount, cur)}</div>
                <div className="xacts">
                  {!!e.billIds?.length && <button className="ibtn" aria-label={`View ${e.billIds.length} bill(s)`} title="Bills" onClick={() => onBills(e)}><Icon name="clip" />{e.billIds.length > 1 && <small>{e.billIds.length}</small>}</button>}
                  <button className={`ibtn ${open === e.id ? 'on' : ''}`} aria-label="Entry details" title="Who added it, and when" onClick={() => setOpen(open === e.id ? null : e.id)}><Icon name="info" /></button>
                  {canEdit(e) && <>
                    <button className="ibtn" aria-label="Edit" title="Edit" onClick={() => onEdit(e)}><Icon name="edit" /></button>
                    <button className="ibtn" aria-label="Delete" title="Delete" onClick={() => onDelete(e)}><Icon name="trash" /></button>
                  </>}
                </div>
              </div>
            </div>
            {open === e.id && (
              <div className="entry-info small-text muted">
                <div>Added by <b>{name(e.createdBy)}</b>{e.createdAt ? <> on {fmtDateTime(e.createdAt)}</> : ''}</div>
                <div>{e.updatedAt
                  ? <>Last changed by <b>{e.updatedBy ? name(e.updatedBy) : 'someone'}</b> on {fmtDateTime(e.updatedAt)}</>
                  : 'Not changed since it was added.'}</div>
                {!canEdit(e) && <div>Only {name(e.createdBy)} or the admin ({adminName}) can change this entry.</div>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The admin picks the group's currency. Amounts are relabelled, not converted. */
function CurrencyModal({ group, onClose }: { group: Group; onClose: () => void }) {
  const [c, setC] = useState<Currency>(group.currency);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (c === group.currency) return onClose();
    setBusy(true);
    try { await setGroupCurrency(group.id, c); onClose(); } catch (e: any) { alert(e.message); setBusy(false); }
  }
  return (
    <Modal title="Group currency" onClose={onClose}>
      <CurrencySelect value={c} onChange={setC} />
      <p className="muted small-text">
        Everyone in “{group.name}” sees all amounts in this currency. Changing it only changes the label: amounts that are already
        entered are not converted.
      </p>
      <div className="row">
        <button className="primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

export function CurrencySelect({ value, onChange }: { value: Currency; onChange: (c: Currency) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as Currency)} aria-label="Currency">
      {(Object.keys(CURRENCIES) as Currency[]).map((k) => <option key={k} value={k}>{k} · {CURRENCIES[k].name} ({CURRENCIES[k].sym.trim()})</option>)}
    </select>
  );
}

function ExpensesTab({ group, expenses, ...listProps }: { group: Group; expenses: Expense[] } & Omit<ListProps, 'items'>) {
  const { name } = listProps;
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
        <span className="muted">{filtered.length} of {expenses.length} · spent {fmt(total, listProps.cur)}</span>
        {active && <button className="link" onClick={() => { setText(''); setPayer(''); setFrom(''); setTo(''); }}>Clear filters</button>}
      </div>
      <fieldset className="dlbox">
        <legend>Download</legend>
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
        <button className="primary" disabled={pdfBusy || filtered.length === 0} onClick={exportPdf}>{pdfBusy ? 'Preparing PDF…' : '⬇ Download PDF'}</button>
        <div className="muted small-text">Uses the filters above{active ? ` (${filtered.length} of ${expenses.length} entries)` : ''}.</div>
      </fieldset>
      {filtered.length === 0 && <p className="muted">No matching entries.</p>}
      <ExpenseList items={filtered} {...listProps} />
    </>
  );
}

interface MenuItem { icon: string; label: string; onClick: () => void; danger?: boolean }

/** ⋯ button with a small dropdown of less frequent group actions. */
function MoreMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="more" ref={ref}>
      <button className="kebab" aria-label="More group options" title="More options" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>⋯</button>
      {open && (
        <div className="menu" role="menu">
          {items.map((it) => (
            <button key={it.label} role="menuitem" className={it.danger ? 'danger' : ''} onClick={() => { setOpen(false); it.onClick(); }}>
              <span className="mi" aria-hidden="true">{it.icon}</span>{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
