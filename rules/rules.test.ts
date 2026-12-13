// Firestore security rules tests. Run with `npm run test:rules` (starts the emulator; needs Java 11+).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  arrayRemove, arrayUnion, deleteDoc, doc, getDoc, getDocs, collection, query, where, setDoc, updateDoc, writeBatch,
  addDoc, collectionGroup, getCountFromServer,
} from 'firebase/firestore';
import { ADMIN_UIDS } from '../src/appConfig';

const ADMIN = ADMIN_UIDS[0];

let env: RulesTestEnvironment;
const TOKEN = 'tok_aaaaaaaaaaaaaaaaaaaa';
const G = 'g1';

const db = (uid: string) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

const group = (extra: object = {}) => ({
  name: 'Goa', memberIds: ['alice', 'bob'],
  members: { alice: { name: 'Alice', photo: '' }, bob: { name: 'Bob', photo: '' } },
  createdBy: 'alice', inviteToken: TOKEN, ...extra,
});
const expense = (extra: object = {}) => ({
  type: 'expense', description: 'Dinner', amount: 30000, paidBy: 'alice',
  splits: { alice: 15000, bob: 15000 }, date: 1765400000000, createdBy: 'alice', createdAt: 1, ...extra,
});

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-spliteasy',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore();
    await setDoc(doc(f, 'groups', G), group());
    await setDoc(doc(f, 'invites', TOKEN), { groupId: G, groupName: 'Goa' });
    await setDoc(doc(f, 'groups', G, 'expenses', 'e1'), expense());
    await setDoc(doc(f, 'groups', G, 'log', 'l1'), { action: 'add', by: 'alice', byName: 'Alice', at: 1 });
  });
});

describe('groups', () => {
  it('only members can read a group', async () => {
    await assertSucceeds(getDoc(doc(db('alice'), 'groups', G)));
    await assertFails(getDoc(doc(db('eve'), 'groups', G)));
    await assertFails(getDoc(doc(anon(), 'groups', G)));
  });

  it('lists only my groups', async () => {
    await assertSucceeds(getDocs(query(collection(db('alice'), 'groups'), where('memberIds', 'array-contains', 'alice'))));
    await assertFails(getDocs(collection(db('eve'), 'groups')));
  });

  it('creates a group with me as the only member and an invite', async () => {
    const f = db('carol');
    const tok = 'tok_cccccccccccccccccccc';
    const b = writeBatch(f);
    b.set(doc(f, 'groups', 'g2'), {
      name: 'Flat', memberIds: ['carol'], members: { carol: { name: 'Carol', photo: '' } }, createdBy: 'carol', inviteToken: tok,
    });
    b.set(doc(f, 'invites', tok), { groupId: 'g2', groupName: 'Flat' });
    await assertSucceeds(b.commit());
  });

  it('rejects a group that adds someone else, or has no token', async () => {
    const f = db('carol');
    await assertFails(setDoc(doc(f, 'groups', 'g3'), {
      name: 'X', memberIds: ['carol', 'dave'], members: { carol: { name: 'C' } }, createdBy: 'carol', inviteToken: TOKEN,
    }));
    await assertFails(setDoc(doc(f, 'groups', 'g4'), {
      name: 'X', memberIds: ['carol'], members: { carol: { name: 'C' } }, createdBy: 'carol',
    }));
  });

  it('joins with the current token only', async () => {
    const join = (uid: string, tok: string) => updateDoc(doc(db(uid), 'groups', G), {
      memberIds: arrayUnion(uid), [`members.${uid}`]: { name: 'New', photo: '' }, joinToken: tok,
    });
    await assertFails(join('eve', 'tok_wrongwrongwrongwrong'));
    await assertSucceeds(join('eve', TOKEN));
  });

  it('a joiner cannot add other people or rename others', async () => {
    await assertFails(updateDoc(doc(db('eve'), 'groups', G), {
      memberIds: arrayUnion('eve', 'mallory'), 'members.eve': { name: 'Eve' }, 'members.mallory': { name: 'M' }, joinToken: TOKEN,
    }));
    await assertFails(updateDoc(doc(db('eve'), 'groups', G), {
      memberIds: arrayUnion('eve'), 'members.eve': { name: 'Eve' }, 'members.alice.name': 'Hacked', joinToken: TOKEN,
    }));
  });

  it('cannot join a group that has no invite token', async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groups', 'old'), {
      name: 'Old', memberIds: ['alice'], members: { alice: { name: 'Alice' } },
    }));
    await assertFails(updateDoc(doc(db('eve'), 'groups', 'old'), {
      memberIds: arrayUnion('eve'), 'members.eve': { name: 'Eve' }, joinToken: TOKEN,
    }));
  });

  it('members rename themselves and the group, not others', async () => {
    await assertSucceeds(updateDoc(doc(db('bob'), 'groups', G), { 'members.bob.name': 'Bobby' }));
    await assertSucceeds(updateDoc(doc(db('bob'), 'groups', G), { name: 'Goa 2026' }));
    await assertFails(updateDoc(doc(db('bob'), 'groups', G), { 'members.alice.name': 'X' }));
  });

  it('members can leave but not remove others', async () => {
    await assertFails(updateDoc(doc(db('bob'), 'groups', G), { memberIds: arrayRemove('alice') }));
    await assertSucceeds(updateDoc(doc(db('bob'), 'groups', G), {
      memberIds: arrayRemove('bob'), 'members.bob': { name: 'Bob', photo: '', left: true },
    }));
  });

  it('only the last member can delete a group', async () => {
    await assertFails(deleteDoc(doc(db('alice'), 'groups', G)));
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'groups', G), { memberIds: ['alice'] }));
    await assertSucceeds(deleteDoc(doc(db('alice'), 'groups', G)));
  });
});

describe('existing groups from before Phase 1', () => {
  it('members keep adding, editing and renaming in an old group with a long name and no token', async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groups', 'legacy'), {
      name: 'A very long group name from before the limits existed, well over sixty characters',
      memberIds: ['alice', 'bob'], members: { alice: { name: 'alice.longname@example.com', photo: 'x' }, bob: { name: 'Bob', photo: '' } },
    }));
    const f = db('bob');
    await assertSucceeds(setDoc(doc(f, 'groups', 'legacy', 'expenses', 'x'), expense({ createdBy: 'bob' })));
    await assertSucceeds(updateDoc(doc(f, 'groups', 'legacy'), { 'members.bob.name': 'Bobby' }));
    // First visit after the update gives the old group an invite token.
    const tok = 'tok_legacylegacylegacyl';
    const b = writeBatch(f);
    b.update(doc(f, 'groups', 'legacy'), { inviteToken: tok });
    b.set(doc(f, 'invites', tok), { groupId: 'legacy', groupName: 'Old' });
    await assertSucceeds(b.commit());
  });
});

describe('user settings', () => {
  it('only I can read and change my hidden-groups list', async () => {
    await assertSucceeds(setDoc(doc(db('alice'), 'users', 'alice'), { hidden: [G] }));
    await assertSucceeds(getDoc(doc(db('alice'), 'users', 'alice')));
    await assertFails(getDoc(doc(db('bob'), 'users', 'alice')));
    await assertFails(setDoc(doc(db('bob'), 'users', 'alice'), { hidden: [] }));
    await assertFails(setDoc(doc(db('alice'), 'users', 'alice'), { hidden: [G], other: 1 }));
    await assertSucceeds(deleteDoc(doc(db('alice'), 'users', 'alice')));
  });
});

describe('invites', () => {
  it('can be read by token but not listed', async () => {
    await assertSucceeds(getDoc(doc(db('eve'), 'invites', TOKEN)));
    await assertFails(getDocs(collection(db('eve'), 'invites')));
    await assertFails(getDoc(doc(anon(), 'invites', TOKEN)));
  });

  it('a member resets the link; a non-member cannot forge one', async () => {
    const tok = 'tok_newnewnewnewnewnewne';
    const f = db('bob');
    const b = writeBatch(f);
    b.delete(doc(f, 'invites', TOKEN));
    b.update(doc(f, 'groups', G), { inviteToken: tok });
    b.set(doc(f, 'invites', tok), { groupId: G, groupName: 'Goa' });
    await assertSucceeds(b.commit());
    await assertFails(setDoc(doc(db('eve'), 'invites', 'tok_evilevilevilevilevil'), { groupId: G, groupName: 'Goa' }));
  });
});

describe('expenses', () => {
  const ref = (uid: string, id = 'e2') => doc(db(uid), 'groups', G, 'expenses', id);

  it('members add valid expenses', async () => {
    await assertSucceeds(setDoc(ref('alice'), expense()));
    await assertFails(setDoc(ref('eve'), expense({ createdBy: 'eve' })));
  });

  it('rejects bad data', async () => {
    await assertFails(setDoc(ref('alice'), expense({ amount: 10.5 })));
    await assertFails(setDoc(ref('alice'), expense({ amount: 0 })));
    await assertFails(setDoc(ref('alice'), expense({ amount: 2000000000 })));
    await assertFails(setDoc(ref('alice'), expense({ paidBy: 'eve' })));
    await assertFails(setDoc(ref('alice'), expense({ splits: { alice: 15000, eve: 15000 } })));
    await assertFails(setDoc(ref('alice'), expense({ description: 'x'.repeat(101) })));
    await assertFails(setDoc(ref('bob'), expense({ createdBy: 'alice' }))); // only the admin may create in another's name
    await assertFails(setDoc(ref('alice'), expense({ extra: 1 })));
    await assertFails(setDoc(ref('alice'), expense({ billIds: ['a', 'b', 'c', 'd'] })));
  });

  it('only the creator or the admin can change an expense', async () => {
    // e1 was added by alice, who created the group (admin).
    await assertFails(setDoc(ref('bob', 'e1'), expense({ amount: 40000, updatedBy: 'bob', updatedAt: 2 })));
    await assertFails(deleteDoc(ref('bob', 'e1')));
    // bob's own entry: bob can edit it, and so can alice as admin.
    await assertSucceeds(setDoc(ref('bob', 'e3'), expense({ createdBy: 'bob' })));
    await assertSucceeds(setDoc(ref('bob', 'e3'), expense({ createdBy: 'bob', amount: 50000, updatedBy: 'bob', updatedAt: 2 })));
    await assertSucceeds(setDoc(ref('alice', 'e3'), expense({ createdBy: 'bob', amount: 60000, updatedBy: 'alice', updatedAt: 3 })));
    await assertSucceeds(deleteDoc(ref('alice', 'e3')));
  });

  it('edits keep the creator and record the real editor', async () => {
    await assertFails(setDoc(ref('alice', 'e1'), expense({ createdBy: 'bob' })));
    await assertFails(setDoc(ref('alice', 'e1'), expense({ updatedBy: 'bob', updatedAt: 2 })));
  });

  it('without a recorded creator, the first member is admin; if the creator left, the next one is', async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore();
      await setDoc(doc(f, 'groups', 'old'), { name: 'Old', memberIds: ['bob', 'alice'], members: { bob: { name: 'B' }, alice: { name: 'A' } } });
      await setDoc(doc(f, 'groups', 'old', 'expenses', 'x'), expense());
      await setDoc(doc(f, 'groups', 'gone'), { name: 'Gone', createdBy: 'carol', memberIds: ['bob', 'alice'], members: { bob: { name: 'B' }, alice: { name: 'A' } } });
      await setDoc(doc(f, 'groups', 'gone', 'expenses', 'x'), expense({ createdBy: 'alice' }));
    });
    await assertSucceeds(setDoc(doc(db('bob'), 'groups', 'old', 'expenses', 'x'), expense({ amount: 1000, updatedBy: 'bob', updatedAt: 2 })));
    await assertSucceeds(setDoc(doc(db('bob'), 'groups', 'gone', 'expenses', 'x'), expense({ amount: 1000, updatedBy: 'bob', updatedAt: 2 })));
  });

  it('non-members cannot read or delete', async () => {
    await assertFails(getDoc(ref('eve', 'e1')));
    await assertFails(deleteDoc(ref('eve', 'e1')));
  });
});

describe('bills and log', () => {
  it('bills: members only, size-capped, no edits', async () => {
    const b = (uid: string, data: string) => setDoc(doc(db(uid), 'groups', G, 'bills', 'b1'), { expenseId: 'e1', data, by: uid, at: 1 });
    await assertSucceeds(b('alice', 'data:image/jpeg;base64,AAAA'));
    await assertFails(updateDoc(doc(db('alice'), 'groups', G, 'bills', 'b1'), { data: 'x' }));
    await assertFails(b('eve', 'data:image/jpeg;base64,AAAA'));
    await assertFails(setDoc(doc(db('alice'), 'groups', G, 'bills', 'b2'), { expenseId: 'e1', data: 'x'.repeat(600000), by: 'alice', at: 1 }));
  });

  it('bills: removed by the uploader, the expense creator or the admin only', async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore();
      await setDoc(doc(f, 'groups', G, 'expenses', 'eb'), expense({ createdBy: 'bob' }));
      await setDoc(doc(f, 'groups', G, 'bills', 'bb'), { expenseId: 'eb', data: 'x', by: 'bob', at: 1 });
      await setDoc(doc(f, 'groups', G, 'bills', 'ba'), { expenseId: 'e1', data: 'x', by: 'alice', at: 1 });
    });
    await assertFails(deleteDoc(doc(db('bob'), 'groups', G, 'bills', 'ba')));
    await assertSucceeds(deleteDoc(doc(db('alice'), 'groups', G, 'bills', 'bb')));
  });

  it('log is append-only while others are in the group', async () => {
    const l = doc(db('alice'), 'groups', G, 'log', 'l2');
    await assertSucceeds(setDoc(l, { action: 'edit', by: 'alice', byName: 'Alice', at: 2 }));
    await assertFails(setDoc(doc(db('alice'), 'groups', G, 'log', 'l3'), { action: 'edit', by: 'bob', byName: 'Bob', at: 2 }));
    await assertFails(updateDoc(doc(db('alice'), 'groups', G, 'log', 'l1'), { byName: 'X' }));
    await assertFails(deleteDoc(doc(db('alice'), 'groups', G, 'log', 'l1')));
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'groups', G), { memberIds: ['alice'] }));
    await assertSucceeds(deleteDoc(doc(db('alice'), 'groups', G, 'log', 'l1')));
  });
});

describe('operator (app admin)', () => {
  it('ADMIN_UIDS in appConfig matches isAppAdmin() in the rules', () => {
    const m = readFileSync('firestore.rules', 'utf8').match(/function isAppAdmin\(\)[^\n]*in (\[[^\]]*\])/);
    if (!m) throw new Error('isAppAdmin() not found');
    const inRules = JSON.parse(m[1].replace(/'/g, '"'));
    if (JSON.stringify(inRules) !== JSON.stringify(ADMIN_UIDS)) throw new Error(`rules ${m[1]} vs appConfig ${ADMIN_UIDS}`);
  });

  it('can count users, groups and expenses; others cannot', async () => {
    await assertSucceeds(getCountFromServer(collection(db(ADMIN), 'groups')));
    await assertSucceeds(getCountFromServer(collection(db(ADMIN), 'users')));
    await assertSucceeds(getCountFromServer(query(collectionGroup(db(ADMIN), 'expenses'), where('type', '==', 'expense'))));
    await assertFails(getCountFromServer(collection(db('alice'), 'groups')));
    await assertFails(getCountFromServer(collection(db('alice'), 'users')));
    await assertFails(getCountFromServer(collectionGroup(db('alice'), 'expenses')));
  });
});

describe('UPI IDs, usage and notifications', () => {
  it('members can add a valid UPI ID to their own entry only', async () => {
    await assertSucceeds(updateDoc(doc(db('bob'), 'groups', G), { 'members.bob.upi': 'bob.k@okhdfcbank' }));
    await assertFails(updateDoc(doc(db('bob'), 'groups', G), { 'members.bob.upi': 'not a upi' }));
    await assertFails(updateDoc(doc(db('bob'), 'groups', G), { 'members.alice.upi': 'bob@ybl' }));
  });

  it('members record when the group was last used', async () => {
    await assertSucceeds(updateDoc(doc(db('bob'), 'groups', G), { lastActivity: Date.now() }));
    await assertFails(updateDoc(doc(db('eve'), 'groups', G), { lastActivity: Date.now() }));
    await assertFails(updateDoc(doc(db('bob'), 'groups', G), { lastActivity: 'now' }));
  });

  it('user doc: own UPI and last-seen only; the operator can read', async () => {
    await assertSucceeds(setDoc(doc(db('bob'), 'users', 'bob'), { upi: 'bob@ybl', lastSeen: 5 }, { merge: true }));
    await assertFails(setDoc(doc(db('bob'), 'users', 'bob'), { upi: 'bob' }, { merge: true }));
    await assertFails(setDoc(doc(db('bob'), 'users', 'bob'), { admin: true }, { merge: true }));
    await assertSucceeds(getDoc(doc(db(ADMIN), 'users', 'bob')));
    await assertFails(getDoc(doc(db('alice'), 'users', 'bob')));
  });

  it('notification tokens are private to their owner', async () => {
    const t = { token: 'fcm-token-abc', at: 1, ua: 'test' };
    await assertSucceeds(setDoc(doc(db('bob'), 'users', 'bob', 'tokens', 't1'), t));
    await assertFails(setDoc(doc(db('alice'), 'users', 'bob', 'tokens', 't2'), t));
    await assertFails(getDoc(doc(db('alice'), 'users', 'bob', 'tokens', 't1')));
    await assertFails(getDoc(doc(db(ADMIN), 'users', 'bob', 'tokens', 't1')));
    await assertSucceeds(deleteDoc(doc(db('bob'), 'users', 'bob', 'tokens', 't1')));
  });
});

describe('feedback', () => {
  const fb = (extra: object = {}) => ({ uid: 'bob', name: 'Bob', kind: 'suggestion', message: 'Add dark mode', at: 1, status: 'new', ...extra });
  it('anyone signed in can send; only the operator can read and manage', async () => {
    await assertSucceeds(setDoc(doc(db('bob'), 'feedback', 'f1'), fb({ contact: 'bob@example.com', page: '#/' })));
    await assertFails(addDoc(collection(db('bob'), 'feedback'), fb({ uid: 'alice' })));
    await assertFails(addDoc(collection(db('bob'), 'feedback'), fb({ kind: 'spam' })));
    await assertFails(addDoc(collection(db('bob'), 'feedback'), fb({ status: 'done' })));
    await assertFails(addDoc(collection(anon(), 'feedback'), fb()));
    await assertFails(getDoc(doc(db('bob'), 'feedback', 'f1')));
    await assertSucceeds(getDoc(doc(db(ADMIN), 'feedback', 'f1')));
    await assertSucceeds(updateDoc(doc(db(ADMIN), 'feedback', 'f1'), { status: 'done' }));
    await assertFails(updateDoc(doc(db(ADMIN), 'feedback', 'f1'), { message: 'x' }));
    await assertSucceeds(deleteDoc(doc(db(ADMIN), 'feedback', 'f1')));
  });
});

describe('restore from the change log', () => {
  it('the admin can bring back someone else\'s deleted expense; others cannot create in another\'s name', async () => {
    const bobs = expense({ createdBy: 'bob', paidBy: 'bob' });
    await assertSucceeds(setDoc(doc(db('alice'), 'groups', G, 'expenses', 'gone'), { ...bobs, updatedBy: 'alice', updatedAt: 2 }));
    await assertFails(setDoc(doc(db('bob'), 'groups', G, 'expenses', 'gone2'), expense({ createdBy: 'alice' })));
    await assertSucceeds(setDoc(doc(db('bob'), 'groups', G, 'expenses', 'mine'), bobs));
  });

  it('restore entries can be logged', async () => {
    await assertSucceeds(setDoc(doc(db('bob'), 'groups', G, 'log', 'r1'), { action: 'restore', by: 'bob', byName: 'Bob', at: 3, expenseId: 'e1' }));
    await assertFails(setDoc(doc(db('bob'), 'groups', G, 'log', 'r2'), { action: 'purge', by: 'bob', byName: 'Bob', at: 3 }));
  });
});

describe('currency', () => {
  it('a new group may have a currency; only the admin changes it later', async () => {
    const mine = { name: 'Paris', memberIds: ['bob'], members: { bob: { name: 'Bob' } }, createdBy: 'bob', inviteToken: 'tok_bbbbbbbbbbbbbbbbbbbb' };
    await assertSucceeds(setDoc(doc(db('bob'), 'groups', 'g2'), { ...mine, currency: 'EUR' }));
    await assertFails(setDoc(doc(db('bob'), 'groups', 'g3'), { ...mine, currency: 'euro' }));
    await assertSucceeds(updateDoc(doc(db('alice'), 'groups', G), { currency: 'USD' }));
    await assertFails(updateDoc(doc(db('bob'), 'groups', G), { currency: 'GBP' }));
    await assertFails(updateDoc(doc(db('alice'), 'groups', G), { currency: 'usd' }));
  });

  it('my default currency is saved in my user doc', async () => {
    await assertSucceeds(setDoc(doc(db('bob'), 'users', 'bob'), { currency: 'AED' }, { merge: true }));
    await assertFails(setDoc(doc(db('bob'), 'users', 'bob'), { currency: 5 }, { merge: true }));
  });
});
