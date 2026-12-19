import { production } from "./firebaseConfig";
import { decodeJournal, limit, snapshot, switchJournal } from "./journal";
import type { Transport } from "./journal";
import { mergeStates } from "./syncModel";

import { android, clearGoogle, googleToken, testing } from "./android";

const config = testing ? {
  projectId: "demo-intentwise", apiKey: "demo-key", appId: "demo-intentwise",
  authDomain: "demo-intentwise.firebaseapp.com", databaseURL: "https://demo-intentwise-default-rtdb.firebaseio.com",
} : production;
export const cloudEnabled = !!config && (android || testing || location.origin === "https://intent-wise-silk.vercel.app");

type Controls = { login: () => Promise<void>; logout: () => Promise<void> };
let controls: Controls | undefined;

export async function login() {
  if (!controls) throw new Error("Not ready");
  await controls.login();
}
export async function logout() {
  if (!controls) throw new Error("Not ready");
  await controls.logout();
}

export async function startCloud() {
  if (!cloudEnabled || !config) return;
  const [{ initializeApp }, authSDK, dbSDK] = await Promise.all([
    import("firebase/app"), import("firebase/auth"), import("firebase/database"),
  ]);
  const app = initializeApp(config);
  // Native Android never needs the hosted browser OAuth iframe.
  const auth = android ? authSDK.initializeAuth(app, {
    persistence: [authSDK.indexedDBLocalPersistence, authSDK.browserLocalPersistence],
  }) : authSDK.getAuth(app);
  // A web long-poll fallback would need remote scripts in the packaged page.
  if (android) dbSDK.forceWebSockets();
  const db = dbSDK.getDatabase(app);
  if (testing) {
    authSDK.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    dbSDK.connectDatabaseEmulator(db, "127.0.0.1", 9000);
  }
  const provider = new authSDK.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  controls = {
    async login() {
      if (android) {
        const credential = authSDK.GoogleAuthProvider.credential(await googleToken());
        await authSDK.signInWithCredential(auth, credential);
      } else {
        await authSDK.signInWithPopup(auth, provider);
      }
    },
    async logout() {
      const current = snapshot();
      await authSDK.signOut(auth);
      if (android) clearGoogle();
      if (current.account && current.status === "Synced") {
        localStorage.removeItem('intentwise:v1:' + current.account.project + ':' + current.account.uid);
      }
    },
  };
  await new Promise<void>((resolve, reject) => {
    authSDK.onAuthStateChanged(auth, user => {
      if (!user) { switchJournal(null); resolve(); return; }
      const record = dbSDK.ref(db, 'journals/' + user.uid);
      const transport: Transport = {
        watch(onData, onConnection, onError) {
          const disconnect = dbSDK.onValue(dbSDK.ref(db, ".info/connected"), s => onConnection(s.val() === true));
          const stop = dbSDK.onValue(record, snap => {
            try { onData(decodeJournal(snap.val())); } catch { onError(); }
          }, onError);
          return () => { stop(); disconnect(); };
        },
        async commit(local) {
          // A transaction retries with the latest server value if another device won the race.
          // Encoding preserves empty arrays and nulls that RTDB would otherwise remove.
          const result = await dbSDK.runTransaction(record, raw => {
            if (auth.currentUser?.uid !== user.uid) return;
            const json = JSON.stringify(mergeStates(decodeJournal(raw), local));
            if (json.length <= limit) return json;
          }, { applyLocally: false });
          if (!result.committed) throw new Error("Sync was interrupted");
          return decodeJournal(result.snapshot.val());
        },
      };
      switchJournal({ uid: user.uid, email: user.email || "Google account", project: config.projectId! }, transport);
      resolve();
    }, reject);
  });
}
