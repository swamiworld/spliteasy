# SplitEzy

Splitwise-style expense splitting for India (₹). A static PWA on Firebase Hosting (and GitHub Pages, which redirects
once `canonicalOrigin` is set), with Firebase Auth (Google sign-in) and Firestore. No Cloud Functions.

- **Going live / console steps:** see [LAUNCH.md](LAUNCH.md).
- **Public settings** (operator, support email, UPI ID, new address, App Check key): `src/appConfig.ts`.
- **Security rules:** `firestore.rules`, tested in `rules/rules.test.ts`. Publish them in the Firebase console whenever they change, before pushing app code that depends on them.
- **Legal pages:** `privacy.html` and `terms.html` (placeholders are filled from `src/appConfig.ts` at build time).

## Develop
```
npm install
npm run dev          # real Firebase project
npm run dev:emu      # local emulators + fake sign-in (Java 17 on PATH)
npm test             # unit tests
npm run test:rules   # security rules on the emulator (Java 17 on PATH)
npm run build
```

## Deploy
Push to `main`. GitHub Actions runs both test suites, builds, deploys to GitHub Pages, and deploys to Firebase
Hosting when the `FIREBASE_SERVICE_ACCOUNT_SPLITEASY_8464A` secret exists.

## Invites
Group page → "Invite people" shares `#/i/{token}`. "Reset invite link" makes the old link stop working.

## Share preview image

`public/og.png` is the picture WhatsApp, Telegram, X and LinkedIn show when someone shares a SplitEzy link. Its source
is `design/og-image.svg`. After editing the SVG, re-render the PNG at 1200×630 with headless Chrome (Windows):

```powershell
& "C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --hide-scrollbars --force-device-scale-factor=1 --window-size=1200,630 --screenshot="$PWD\public\og.png" "file:///$($PWD -replace '\\','/')/design/og-image.svg"
```

WhatsApp caches previews per link, so a changed image can take a while to show up for links already shared.
