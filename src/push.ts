import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { app, db } from './firebase';
import { APP } from './appConfig';

const FLAG = 'splitezy-push';

export type PushState = 'unsupported' | 'needs-install' | 'off' | 'on' | 'blocked';

const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;

export function pushState(): PushState {
  if (!APP.vapidKey || !('serviceWorker' in navigator) || !('Notification' in window)) return 'unsupported';
  // iPhones only allow notifications for apps added to the Home Screen.
  if (!('PushManager' in window)) return isIOS() && !standalone() ? 'needs-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && localStorage.getItem(FLAG) ? 'on' : 'off';
}

async function sha(s: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

async function currentToken() {
  const reg = await navigator.serviceWorker.register('./sw.js');
  const { getMessaging, getToken } = await import('firebase/messaging');
  return getToken(getMessaging(app), { vapidKey: APP.vapidKey, serviceWorkerRegistration: reg });
}

/** Asks permission, then registers this device for notifications. */
export async function enablePush(uid: string) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications were not allowed.');
  const token = await currentToken();
  await setDoc(doc(db, 'users', uid, 'tokens', await sha(token)), { token, at: Date.now(), ua: navigator.userAgent.slice(0, 200) });
  localStorage.setItem(FLAG, uid);
}

export async function disablePush(uid: string) {
  try {
    const token = await currentToken();
    await deleteDoc(doc(db, 'users', uid, 'tokens', await sha(token)));
    const { getMessaging, deleteToken } = await import('firebase/messaging');
    await deleteToken(getMessaging(app));
  } finally { localStorage.removeItem(FLAG); }
}

/** Tokens change now and then; refresh this device's once per day while notifications are on. */
export function refreshPush(uid: string) {
  if (pushState() !== 'on' || localStorage.getItem(FLAG) !== uid) return;
  const key = `${FLAG}-at`;
  if (Date.now() - Number(localStorage.getItem(key) || 0) < 86_400_000) return;
  enablePush(uid).then(() => localStorage.setItem(key, String(Date.now()))).catch(() => {});
}
