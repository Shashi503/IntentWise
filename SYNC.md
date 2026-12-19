# IntentWise accounts

The live origin is https://intent-wise-silk.vercel.app. Google sign-in uses
Firebase Authentication. Production sync runs on the live origin and in
the signed Android app. Preview websites stay local. Firebase web settings
and the Google web OAuth client ID are public client identifiers. Never add
admin credentials, OAuth client secrets or signing keys to this repository.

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

## Android sign-in

Install v0.3 over v0.1 or v0.2 without uninstalling. Tap the account icon,
choose **Sign in with Google** and select the same account used on the
website. If you have phone-only entries, check the counts and choose
**Copy to my account**. The browser's local journal remains separate until
you copy it from the website, too. Both devices use one Firebase UID.

The APK bundles the React interface and preserves its original appassets
origin. Android Credential Manager displays the account chooser. It returns
a Google ID token to the local main frame via an origin-restricted AndroidX
message channel. Firebase Auth exchanges it for a persisted session without
embedding a Google login page. Sign-out clears the Firebase session on that
device and requests credential state clearing. The Android build requires
a recent System WebView, Google Play services and internet access to sign in.
Its database connection uses secure WebSockets.

### Rebuild

Use JDK 17, Gradle 8.11.1, Android SDK platform 35 and build tools 35.0.0.
Install frontend dependencies in the repo root. Provide JAVA_HOME,
ANDROID_HOME, PREVIEW_KEY (absolute keystore path), PREVIEW_PASSWORD
(through a secret manager) and APK (absolute output path). Then run
`bash android-preview/build.sh`. Use the original signing key to update an
installed app. A Vercel deployment does not replace packaged Android assets.

The Firebase project must have Google enabled and an Android registration
with the exact application ID and signing certificate SHA-1. The public web
client in `android-preview/res/values/strings.xml` must match the type 3
client in that project's Android configuration. For Play App Signing,
register the Play signing certificate as well. Changing the application ID
creates a separate installation and requires a new Firebase registration.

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
node tests/android.cjs   # mock native account chooser, real local Firebase emulators
```

GitHub pushes deploy the frontend via Vercel. Changes to database rules
must also be tested locally and deployed with
`firebase deploy --only database --project intentwise-sync-503`.
