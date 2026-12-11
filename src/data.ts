import {
  arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query,
  setDoc, updateDoc, where, serverTimestamp, writeBatch, DocumentReference, FieldPath, getAggregateFromServer, sum,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from './firebase';
import { netBalances, Expense } from './balances';
import { kindsOf, snap, LogEntry, LogKind, Snap } from './changes';
import { LIMITS } from './appConfig';

export interface Member { name: string; photo?: string; left?: boolean }
export interface Group {
  id: string; name: string; memberIds: string[]; members: Record<string, Member>;
  inviteToken?: string; createdBy?: string; createdAt?: number;
}

/** Mirrors isAdmin() in firestore.rules: the creator while still a member, else the first member. */
export function adminOf(g: Group): string | undefined {
  return g.createdBy && g.memberIds.includes(g.createdBy) ? g.createdBy : g.memberIds[0];
}

/** Whether I may edit or delete an expense: I added it, or I am the group admin. */
export const canChange = (g: Group, e: { createdBy: string }, uid: string) => e.createdBy === uid || adminOf(g) === uid;
export type ExpenseData = Omit<Expense, 'id'>;

const toGroup = (id: string, d: any): Group => ({
  id, name: d.name, memberIds: d.memberIds ?? [], members: d.members ?? {},
  inviteToken: d.inviteToken, createdBy: d.createdBy,
  createdAt: typeof d.createdAt?.toMillis === 'function' ? d.createdAt.toMillis() : undefined,
});
// Only the Google display name and photo are shared with the group, never the email.
const memberOf = (u: User): Member => ({
  name: (u.displayName || 'Member').slice(0, LIMITS.memberName), photo: u.photoURL || '',
});

/** 128-bit random, URL-safe invite token. */
export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function watchGroups(uid: string, cb: (g: Group[]) => void) {
  const q = query(collection(db, 'groups'), where('memberIds', 'array-contains', uid));
  return onSnapshot(q, (s) => cb(s.docs.map((d) => toGroup(d.id, d.data()))));
}

export function watchGroup(id: string, cb: (g: Group | null) => void) {
  return onSnapshot(doc(db, 'groups', id), (s) => cb(s.exists() ? toGroup(s.id, s.data()) : null), () => cb(null));
}

export async function createGroup(name: string, u: User) {
  const ref = doc(collection(db, 'groups'));
  const tok = newToken();
  const batch = writeBatch(db);
  batch.set(ref, {
    name: name.slice(0, LIMITS.groupName), memberIds: [u.uid], members: { [u.uid]: memberOf(u) },
    createdAt: serverTimestamp(), createdBy: u.uid, inviteToken: tok,
  });
  batch.set(doc(db, 'invites', tok), { groupId: ref.id, groupName: name.slice(0, LIMITS.groupName) });
  await batch.commit();
  return ref.id;
}

/**
 * Gives the group a new invite token. The old link (if any) stops working.
 * Also used to add a token to groups created before invite tokens existed.
 */
export async function resetInvite(g: Group) {
  const tok = newToken();
  const batch = writeBatch(db);
  if (g.inviteToken) batch.delete(doc(db, 'invites', g.inviteToken));
  batch.update(doc(db, 'groups', g.id), { inviteToken: tok });
  batch.set(doc(db, 'invites', tok), { groupId: g.id, groupName: g.name });
  await batch.commit();
  return tok;
}

export interface Invite { groupId: string; groupName: string }

export async function readInvite(tok: string): Promise<Invite | null> {
  const s = await getDoc(doc(db, 'invites', tok));
  return s.exists() ? (s.data() as Invite) : null;
}

/** Joins via an invite. Returns quietly if already a member. */
export async function joinGroup(inv: Invite, tok: string, u: User) {
  try {
    const g = await getDoc(doc(db, 'groups', inv.groupId));
    if (g.exists() && (g.data().memberIds ?? []).includes(u.uid)) return;
  } catch { /* not a member yet: reading is not allowed */ }
  await updateDoc(doc(db, 'groups', inv.groupId), {
    memberIds: arrayUnion(u.uid), [`members.${u.uid}`]: memberOf(u), joinToken: tok,
  });
}

/** Display name used only inside this group. */
export const renameMe = (gid: string, uid: string, name: string) =>
  updateDoc(doc(db, 'groups', gid), { [`members.${uid}.name`]: name.slice(0, LIMITS.memberName) });

/** Newest first: by expense date, then by entry time. */
export function watchExpenses(gid: string, cb: (e: Expense[]) => void) {
  const q = query(collection(db, 'groups', gid, 'expenses'), orderBy('date', 'desc'));
  return onSnapshot(q, (s) => {
    const list = s.docs.map((d) => ({ id: d.id, ...(d.data() as ExpenseData) }));
    list.sort((a, b) => b.date - a.date || (b.createdAt ?? 0) - (a.createdAt ?? 0));
    cb(list);
  });
}

const toLog = (d: { id: string; data: () => any }): LogEntry => ({ id: d.id, ...(d.data() as Omit<LogEntry, 'id'>) });
const logQuery = (gid: string, n: number, kind?: LogKind) => {
  const col = collection(db, 'groups', gid, 'log');
  return kind
    ? query(col, where('kinds', 'array-contains', kind), orderBy('at', 'desc'), limit(n))
    : query(col, orderBy('at', 'desc'), limit(n));
};

/**
 * Live change log, newest first, optionally only edits that changed the amount or the split.
 * Keep n small: every entry is a billed read.
 */
export function watchLog(gid: string, n: number, kind: LogKind | undefined, cb: (l: LogEntry[]) => void) {
  return onSnapshot(logQuery(gid, n, kind), (s) => cb(s.docs.map(toLog)), async () => {
    // The filtered query needs an index; until it exists, filter the latest entries here instead.
    if (!kind) return cb([]);
    const all = await fetchLog(gid, 100).catch(() => []);
    cb(all.filter((l) => l.before && l.after && kindsOf(l.before, l.after).includes(kind)).slice(0, n));
  });
}

export async function fetchLog(gid: string, n = 100): Promise<LogEntry[]> {
  return (await getDocs(logQuery(gid, n))).docs.map(toLog);
}

// ---- Leaving groups and deleting accounts ----

async function deleteAll(refs: DocumentReference[]) {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    refs.slice(i, i + 400).forEach((r) => batch.delete(r));
    await batch.commit();
  }
}

/** Deletes a group and everything in it. Only allowed for its last member. */
async function deleteGroupData(g: Group) {
  if (g.inviteToken) await deleteDoc(doc(db, 'invites', g.inviteToken)).catch(() => {});
  for (const sub of ['bills', 'expenses', 'log']) {
    const s = await getDocs(collection(db, 'groups', g.id, sub));
    await deleteAll(s.docs.map((d) => d.ref));
  }
  await deleteDoc(doc(db, 'groups', g.id));
}

/** My balance in a group, in paise (positive = I am owed). */
export async function myBalance(g: Group, uid: string) {
  const s = await getDocs(collection(db, 'groups', g.id, 'expenses'));
  const ex = s.docs.map((d) => ({ id: d.id, ...(d.data() as ExpenseData) }));
  return netBalances(ex, g.memberIds)[uid] ?? 0;
}

/**
 * Leaves a group. The last member leaving deletes the group. Callers must check
 * that the balance is zero first. My name stays so old entries still read well,
 * unless `anonymise` is set (account deletion).
 */
export async function leaveGroup(g: Group, uid: string, anonymise = false) {
  if (g.memberIds.length === 1 && g.memberIds[0] === uid) return deleteGroupData(g);
  const name = anonymise ? 'Deleted user' : (g.members[uid]?.name ?? 'Member');
  await updateDoc(doc(db, 'groups', g.id), {
    memberIds: arrayRemove(uid),
    [`members.${uid}`]: { name, photo: '', left: true },
  });
}

/**
 * My balance in a group (positive = I get back), for the groups list. Uses two server-side sums, which
 * cost about one read each instead of reading every expense; falls back to reading them if sums fail.
 */
export async function myBalanceQuick(g: Group, uid: string): Promise<number> {
  const col = collection(db, 'groups', g.id, 'expenses');
  try {
    const [paid, owed] = await Promise.all([
      getAggregateFromServer(query(col, where('paidBy', '==', uid)), { v: sum('amount') }),
      getAggregateFromServer(col, { v: sum(new FieldPath('splits', uid)) }),
    ]);
    return Math.round(paid.data().v - owed.data().v);
  } catch {
    return myBalance(g, uid);
  }
}

// ---- Private list settings: users/{uid} = { hidden: groupId[] } ----

export function watchHidden(uid: string, cb: (hidden: string[]) => void) {
  return onSnapshot(doc(db, 'users', uid), (s) => cb((s.data()?.hidden as string[]) ?? []), () => cb([]));
}

/** Hides a group from my list (or shows it again). Only affects me. */
export const setHidden = (uid: string, gid: string, hide: boolean) =>
  setDoc(doc(db, 'users', uid), { hidden: hide ? arrayUnion(gid) : arrayRemove(gid) }, { merge: true });

export async function myGroups(uid: string): Promise<Group[]> {
  const s = await getDocs(query(collection(db, 'groups'), where('memberIds', 'array-contains', uid)));
  return s.docs.map((d) => toGroup(d.id, d.data()));
}

/** Groups (other than ones I am alone in) where I still owe or am owed money. */
export async function unsettledGroups(uid: string): Promise<{ group: Group; balance: number }[]> {
  const out: { group: Group; balance: number }[] = [];
  for (const g of await myGroups(uid)) {
    if (g.memberIds.length === 1) continue;
    const b = await myBalance(g, uid);
    if (b !== 0) out.push({ group: g, balance: b });
  }
  return out;
}

/** Removes me from every group (deleting groups I am alone in). Run before deleting the auth user. */
export async function eraseMyData(uid: string) {
  for (const g of await myGroups(uid)) await leaveGroup(g, uid, true);
  await deleteDoc(doc(db, 'users', uid)).catch(() => {});
}

export interface BillChanges {
  keep: string[];   // existing bill ids to retain
  remove: string[]; // existing bill ids to delete
  add: string[];    // new compressed images (data URLs)
}

/** Bills live in their own subcollection so listing expenses never downloads images. */
export async function loadBill(gid: string, billId: string): Promise<string | null> {
  const s = await getDoc(doc(db, 'groups', gid, 'bills', billId));
  return s.exists() ? (s.data().data as string) : null;
}

/** Add (id = null) or edit an expense and write an audit entry, atomically. */
export async function saveExpense(
  gid: string, id: string | null, data: Omit<ExpenseData, 'billIds'>, actor: { uid: string; name: string },
  before: Snap | null, bills: BillChanges = { keep: [], remove: [], add: [] },
) {
  const expRef = id ? doc(db, 'groups', gid, 'expenses', id) : doc(collection(db, 'groups', gid, 'expenses'));
  const logRef = doc(collection(db, 'groups', gid, 'log'));
  const batch = writeBatch(db);

  const newIds = bills.add.map((img) => {
    const ref = doc(collection(db, 'groups', gid, 'bills'));
    batch.set(ref, { expenseId: expRef.id, data: img, by: actor.uid, at: Date.now() });
    return ref.id;
  });
  for (const b of bills.remove) batch.delete(doc(db, 'groups', gid, 'bills', b));

  const now = Date.now();
  const full: ExpenseData = {
    ...data, billIds: [...bills.keep, ...newIds],
    ...(before ? { updatedBy: actor.uid, updatedAt: now } : {}),
  };
  const entry: Omit<LogEntry, 'id'> = {
    action: before ? 'edit' : 'add', expenseId: expRef.id, by: actor.uid, byName: actor.name, at: now,
    description: full.description, amount: full.amount, after: snap(full),
    ...(before ? { before, kinds: kindsOf(before, snap(full)) } : {}),
  };
  batch.set(expRef, full);
  batch.set(logRef, entry);
  await batch.commit();
}

export async function deleteExpense(gid: string, e: Expense, actor: { uid: string; name: string }) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'groups', gid, 'expenses', e.id));
  for (const b of e.billIds ?? []) batch.delete(doc(db, 'groups', gid, 'bills', b));
  batch.set(doc(collection(db, 'groups', gid, 'log')), {
    action: 'delete', expenseId: e.id, by: actor.uid, byName: actor.name, at: Date.now(),
    description: e.description, amount: e.amount, before: snap(e),
  } satisfies Omit<LogEntry, 'id'>);
  await batch.commit();
}
