# IntentWise accounts

The live origin is https://intent-wise-silk.vercel.app. Google sign-in uses
Firebase Authentication. Only this origin and the explicit local emulator
mode turn on cloud features. Preview deployments can run locally without
accessing the production database. The Firebase Web settings identify a
public browser client. Never include admin or OAuth credentials in this repo.

## Data ownership

- Signed-out entries stay in the original browser keys. Signing in opens a
  separate journal and offers to copy missing local entries. A local copy
  remains visible after signing out. Use a private browser profile.
- Signed-in data is cached under the Firebase project and UID. A normal
  synced sign-out clears the account cache. Unsynced changes are kept for
  the same account on that device. Wait for **Synced** before switching.
- The Realtime Database rules restrict each journal to its Google-authenticated
  owner. Project administrators can access the database. Data is not
  end-to-end encrypted. Exported backups are plain JSON.
- Edits merge within a transaction. Independent IDs are retained, deleted
  IDs stay deleted, and separate task title and status changes merge.
  Competing edits to the same field use logical timestamps with stable
  tie-breaking. Any extra open blocks can be ended without scoring.
- This version stores one versioned snapshot per account, capped at
  2,000,000 characters. Downloads and transactions transfer the snapshot.
  Monitor database usage before a broad launch. Offline changes can queue in
  an open session. Cold browser starts still need internet access.

## Android preview

Install v0.2 over v0.1 using the same signing key. Export data to a private
file, tap **Open online**, sign in, then open the account menu and choose
**Import file**. Check the counts before confirming. Keep using the browser
or install that site from Chrome for future cloud edits. The WebView remains
an independent offline journal and never handles Google credentials.

## Local verification

Use Node 24, Firebase CLI, a compatible Java runtime and Chrome. In separate
terminals from the repo root run these commands after installing dependencies.

```sh
firebase emulators:start --only auth,database --project demo-intentwise
npm run dev -- --mode emulator --host 127.0.0.1 --port 5183
```

The emulator mode uses local fake identities. Open http://127.0.0.1:5183
in two separate browser profiles. Automated tests use no personal data.

```sh
npm run check
node --experimental-strip-types --test tests/*.mjs
# Optional, with Playwright available in your Node environment
node tests/devices.cjs
```

GitHub pushes deploy the frontend via Vercel. Changes to database rules
must also be tested locally and deployed with
`firebase deploy --only database --project intentwise-sync-503`.
