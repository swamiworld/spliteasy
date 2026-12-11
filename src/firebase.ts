import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';
import { APP } from './appConfig';

const app = initializeApp(firebaseConfig);

// App Check proves requests come from this site, not a script. Off until a site key is set,
// and skipped on localhost (which would need a debug token).
if (APP.appCheckSiteKey && !['localhost', '127.0.0.1'].includes(location.hostname)) {
  import('firebase/app-check').then(({ initializeAppCheck, ReCaptchaV3Provider }) =>
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(APP.appCheckSiteKey), isTokenAutoRefreshEnabled: true }));
}

export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

// `npm run dev:emu`: local emulators with fake sign-in, so nothing touches real data.
if (import.meta.env.VITE_EMULATORS) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  // Test hook for scripted checks: __emu.signInAs('alice', 'Alice'). The emulator accepts unsigned tokens.
  Promise.all([import('firebase/auth'), import('./data')]).then(([fa, data]) => {
    const { GoogleAuthProvider, signInWithCredential } = fa;
    (window as any).__emu = {
      auth, data, fa,
      signInAs: (sub: string, name: string) => signInWithCredential(auth, GoogleAuthProvider.credential(
        JSON.stringify({ sub, name, email: `${sub}@example.com`, email_verified: true }))),
    };
  });
}
