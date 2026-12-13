// Sends a notification to the people an expense involves whenever someone adds, edits or deletes it.
// Triggered by the group's change log (groups/{gid}/log/{lid}), which every change writes to.
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { setGlobalOptions } = require('firebase-functions/v2');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();
setGlobalOptions({ region: 'asia-south1', maxInstances: 10, memory: '256MiB' });

const APP_URL = 'https://splitezy.in';
// Must match CURRENCIES in src/money.ts. Groups without a currency are in rupees.
const SYMBOLS = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'AED ', SAR: 'SAR ', QAR: 'QAR ', SGD: 'S$', MYR: 'RM', THB: '฿',
  AUD: 'A$', NZD: 'NZ$', CAD: 'C$', HKD: 'HK$', CHF: 'CHF ', ZAR: 'R', LKR: 'Rs ', NPR: 'Rs ', BDT: '৳' };
const moneyIn = (cur) => {
  const c = SYMBOLS[cur] ? cur : 'INR';
  return (p) => SYMBOLS[c] + (p / 100).toLocaleString(c === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const people = (s) => (s ? [s.paidBy, ...Object.keys(s.splits || {})] : []);

/** Title and body for one person, from a log entry. */
function message(l, uid, groupName, memberName, isPayment, rupees = moneyIn('INR')) {
  const who = l.byName || 'Someone';
  const s = l.after || l.before || {};
  const share = s.splits && s.splits[uid];
  if (l.action === 'add') {
    if (isPayment && s.splits[uid]) return [`${who} paid you ${rupees(l.amount)}`, `${groupName} · settle-up recorded`];
    if (isPayment) return [`${who} recorded a payment of ${rupees(l.amount)}`, groupName];
    return [`${who} added “${l.description}” ${rupees(l.amount)}`,
      `${groupName}${share ? ` · your share ${rupees(share)}` : s.paidBy === uid ? ' · paid by you' : ''}`];
  }
  if (l.action === 'delete') return [`${who} deleted “${l.description}” (${rupees(l.amount)})`, groupName];
  if (l.action === 'restore') return [`${who} restored “${l.description}” ${rupees(l.amount)}`,
    `${groupName}${share ? ` · your share ${rupees(share)}` : ''}`];
  const b = l.before || {}, a = l.after || {};
  const bits = [];
  if (b.amount !== a.amount) bits.push(`amount ${rupees(b.amount)} → ${rupees(a.amount)}`);
  const was = (b.splits || {})[uid], now = (a.splits || {})[uid];
  if (was !== now) bits.push(now === undefined ? 'you were removed from the split' : `your share ${was === undefined ? '' : rupees(was) + ' → '}${rupees(now)}`);
  if (b.paidBy !== a.paidBy) bits.push(`paid by ${a.paidBy === uid ? 'you' : memberName(a.paidBy)}`);
  return [`${who} ${l.revertOf ? 'undid an edit to' : 'edited'} “${l.description}”`, `${groupName}${bits.length ? ' · ' + bits.join(', ') : ''}`];
}

exports.notifyOnChange = onDocumentCreated('groups/{gid}/log/{lid}', async (event) => {
  const l = event.data && event.data.data();
  if (!l) return;
  const db = getFirestore();
  const gid = event.params.gid;
  const g = (await db.doc(`groups/${gid}`).get()).data();
  if (!g) return;
  // Settle-up payments read differently from expenses; the log entry doesn't store the type.
  const exp = l.action === 'delete' ? null : (await db.doc(`groups/${gid}/expenses/${l.expenseId}`).get()).data();
  const isPayment = !!exp && exp.type === 'settlement';
  const memberName = (u) => (g.members && g.members[u] && g.members[u].name) || 'someone';
  const targets = [...new Set([...people(l.before), ...people(l.after)])]
    .filter((u) => u !== l.by && (g.memberIds || []).includes(u));

  await Promise.all(targets.map(async (uid) => {
    const snap = await db.collection(`users/${uid}/tokens`).get();
    if (snap.empty) return;
    const [title, body] = message(l, uid, g.name, memberName, isPayment, moneyIn(g.currency));
    const res = await getMessaging().sendEachForMulticast({
      tokens: snap.docs.map((d) => d.data().token),
      data: { title, body, link: `${APP_URL}/#/g/${gid}`, tag: `${gid}-${l.expenseId}` },
      webpush: { headers: { Urgency: 'high', TTL: '86400' } },
    });
    // Forget devices that uninstalled the app or turned notifications off.
    await Promise.all(res.responses.map((r, i) => {
      const code = r.error && r.error.code;
      return code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token'
        ? snap.docs[i].ref.delete() : null;
    }));
  }));
});
