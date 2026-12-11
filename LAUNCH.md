# Phase 1 launch checklist (public web app)

The code is ready. These steps need your accounts, so do them in order.
Run the commands below from the project folder. Steps 3 and 4 must happen together: the new app and the new security rules only work with each other.

## 1. Fill in your details

Edit `src/appConfig.ts`:

| Field | What to put |
|---|---|
| `operator` | Your name, as the person running the app (shown on the privacy and terms pages). |
| `supportEmail` | A contact email you are happy to make public. It is also the grievance contact required by the DPDP Act. A separate Gmail is fine. |
| `dataRegion` | Firebase console → Firestore Database → the location shown at the top (e.g. `asia-south1`). Write it like `India (Mumbai, asia-south1)`. |
| `donate.upiId` | Your UPI ID for donations (e.g. `name@okhdfcbank`). Leave empty to hide the Support page. |
| `donate.payeeName` | The name UPI apps should show. Ideally your name exactly as on your bank account. |

Then read `privacy.html` and `terms.html` once. They are plain-language drafts, not legal advice.

## 2. Upgrade Firebase to Blaze, with a budget alert

The free Spark plan has a hard limit of 50,000 database reads a day. With about 1,000 users the app could hit that, and then it stops working until midnight Pacific time. Blaze keeps the same free allowance and charges only above it. For your size, expect roughly ₹0 to ₹200 a month.

1. Firebase console → ⚙ → **Usage and billing** → **Details & settings** → **Modify plan** → **Blaze**, and add a payment card.
2. Google Cloud console → **Billing** → **Budgets & alerts** → create a budget of **₹500/month**, with email alerts at 50%, 90% and 100%.
   Alerts don't stop spending; they only email you.

## 3. Publish the new security rules

Firebase console → **Firestore Database → Rules**: replace everything with the contents of `firestore.rules`, then click **Publish**.

From this moment, the version on GitHub Pages can no longer create groups or join. Do step 4 straight away.

## 4. Push the code

```powershell
git push
```

GitHub Actions now runs the unit tests and the security-rule tests, then deploys to GitHub Pages as before.

- **Existing groups:** they keep working. Each gets a new invite link the first time a member opens it.
- **Old `#/join/...` links:** they no longer work, and people who open one are told to ask for a new link.

### Message for your friends (after step 4)

> SplitEasy is now SplitEzy! Update: please reload the app (or close and reopen it). Everything is still there. Invite links
> changed, so to add someone, use "Invite people" in the group. Coming soon: a new address, where you'll sign in once.

## 5. Set up Firebase Hosting (the new home of the app)

You get a free address: **https://spliteasy-8464a.web.app**. The firebaseapp.com address works too.

```powershell
npx firebase login
npx firebase init hosting:github
```

When it asks:

| Question | Answer |
|---|---|
| Repository | `swamiworld/spliteasy` (sign in to GitHub as **swamiworld**) |
| Set up the workflow to run a build script before every deploy? | **No** |
| Automatically deploy to the live channel when a PR is merged? | **No** |
| Overwrite existing files? | **No** |

This creates a GitHub secret named `FIREBASE_SERVICE_ACCOUNT_SPLITEASY_8464A`, and our workflow uses it automatically.
If it also wrote new files under `.github/workflows/` (`firebase-hosting-*.yml`), delete them; `deploy.yml` already handles everything.
If the secret ends up with a different name, tell Claude, so `deploy.yml` can be changed to match.

Then trigger a deploy: push any commit, or go to GitHub → **Actions → Deploy → Run workflow**.
Open https://spliteasy-8464a.web.app and sign in. The web.app and firebaseapp.com domains are already allowed for sign-in.

## 6. Connect splitezy.in (bought at Hostinger)

Hostinger keeps the domain; Firebase serves the site. Do this after step 5 works on `spliteasy-8464a.web.app`.

1. Firebase console → **Hosting** → **Add custom domain** → enter `splitezy.in` (no www), and tick
   **Redirect www.splitezy.in to splitezy.in** if offered. Repeat for `www.splitezy.in` if it is a separate step.
2. Firebase shows the DNS records to add: a **TXT** record (proves you own the domain) and one or two **A** records.
3. Hostinger hPanel → **Domains → splitezy.in → DNS / Nameservers → DNS records**:
   - **Delete** the existing **A** record for `@`, and the **CNAME** (or A) for `www`, that point at Hostinger's own servers.
     If your 2-year plan connected the domain to Hostinger hosting, these were added automatically.
   - **Add** exactly what Firebase showed: the TXT and A records for `@`, and the `www` record.
   - **Keep** any **MX** and email-related TXT records (SPF, DKIM), so Hostinger email keeps working.
4. Wait. It usually takes from a few minutes to a few hours, at most about a day. Firebase then issues the HTTPS
   certificate and shows the domain as **Connected**.
5. Firebase → **Authentication → Settings → Authorized domains** → add `splitezy.in` (and `www.splitezy.in`).
   Then Google Cloud console → **APIs & Services → Credentials** → the OAuth client named **Web client (auto created
   by Google Service)** → **Authorized redirect URIs** → add `https://splitezy.in/__/auth/handler` → Save.
6. Tell Claude it shows Connected. Claude then sets `canonicalOrigin: 'https://splitezy.in'` and
   `authDomain: 'splitezy.in'`, so the Google sign-in screen shows your domain. Don't change these earlier: they
   break sign-in and the old address until the domain works.

**Good use for the Hostinger plan:** if it includes email, create **support@splitezy.in** and use it as
`supportEmail`. A support address on your own domain looks more trustworthy than a personal Gmail.

## 7. Move everyone to the new address

Once https://splitezy.in works and sign-in succeeds there, commit and push the `canonicalOrigin` change from step 6.
Visitors to swamiworld.github.io/spliteasy are then redirected to splitezy.in, and invite links still work.
Each person signs in once more on the new address. Ask friends to delete the old home-screen icon and add the new one.

## 8. Google sign-in screen (OAuth consent)

Google Cloud console → **APIs & Services → OAuth consent screen**, also called **Branding**, for project `spliteasy-8464a`:

| Setting | Value |
|---|---|
| App name | The app's name, as in `APP.name` |
| User support email | Your support email |
| App home page | `https://splitezy.in` |
| Privacy policy | `https://splitezy.in/privacy` |
| Terms of service | `https://splitezy.in/terms` |
| Authorized domains | `splitezy.in` and `web.app` |
| Publishing status | **In production** (under Audience) |

You only use the basic scopes (name, email, photo), so no app review is needed. Google may ask you to verify the
brand before it shows the app name and logo, which is free and takes a few days. Google checks that you own the
domain through **Google Search Console**: add `splitezy.in` there with another TXT record in Hostinger DNS.

## 9. Optional, recommended later

- **App Check**, to block scripts and bots:
  1. Google Cloud console (project `spliteasy-8464a`) → **Security → Fraud Defense** (formerly reCAPTCHA Enterprise)
     → **Create key**: type **Website**, domain `splitezy.in`, no checkbox challenge. Classic reCAPTCHA v3 keys
     no longer work for App Check.
  2. Firebase → **App Check → Apps** → the web app → **reCAPTCHA Enterprise** → paste the site key, and set the token
     time to live to **1 day** (fewer checks, so it stays in the free allowance). Put the site key in `appCheckSiteKey`.
  3. Watch the App Check metrics for a week, then click **Enforce** for Cloud Firestore.
  4. Mention reCAPTCHA in the privacy policy (it already says "if enabled").
- **Donations:** money received in your UPI ID is your income, so keep a simple record for your tax return. Some UPI apps refuse "Pay" buttons on websites for personal UPI IDs. The QR code always works.

## Local development

```powershell
npm run dev        # against the real Firebase project
npm run dev:emu    # against local emulators, with fake sign-in (needs Java 17)
npm test           # unit tests
npm run test:rules # security rules tests on the emulator (needs Java 17)
```

The default `java` on this machine is Java 8. Put a newer one first on your PATH:

```powershell
$env:PATH = "C:\Program Files\Amazon Corretto\jdk17.0.6_10\bin;$env:PATH"
```

`firebase-tools` is pinned to version 13 because version 14 and later need Java 21+.
