import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CircleUserRound, CheckCircle2, CloudOff, CloudUpload, Download, Upload, X } from "lucide-react";
import { android, packaged, exportBackup } from "./lib/android";
import { cloudEnabled, login, logout } from "./lib/cloud";
import { data, importJournal, limit, localJournal, missingLocalEntries, snapshot, subscribe } from "./lib/journal";
import { emptyState, importData, readData } from "./lib/syncModel";
import type { AppData } from "./lib/syncModel";

function summary(value: AppData) {
  const count = (n: number, noun: string) => n + " " + noun + (n === 1 ? "" : "s");
  return count(value.blocks.length, "block") + " · " + count(value.tasks.length, "task")
    + " · " + value.categories.length + (value.categories.length === 1 ? " category" : " categories");
}
function download() {
  const json = JSON.stringify({ format: "intentwise-1", ...data() });
  if (android) return exportBackup(json);
  const blob = new Blob([json], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "intentwise-" + new Date().toISOString().slice(0, 10) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export default function Account({ unavailable }: { unavailable: boolean }) {
  const { account, status, ready } = useSyncExternalStore(subscribe, snapshot);
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [backup, setBackup] = useState<AppData | null>(null);
  const [guest, setGuest] = useState<AppData | null>(null);
  const problem = status === "Sync paused" || status === "Storage full";
  const canImport = !account || (ready && !problem && status === "Synced");
  const Icon = !account ? CircleUserRound : status === "Synced" ? CheckCircle2 :
    status === "Offline" || problem ? CloudOff : CloudUpload;
  const show = () => {
    try {
      const local = localJournal();
      setGuest(account && (local.blocks.length || local.categories.length || local.tasks.length) ? local : null);
    } catch { setMessage("This browser’s local journal could not be read."); }
    dialog.current?.showModal();
  };
  useEffect(() => {
    if (account && sessionStorage.getItem("intentwise:signing-in")) {
      sessionStorage.removeItem("intentwise:signing-in");
      show();
    }
  }, [account]);
  useEffect(() => {
    if (problem) show();
  }, [problem]);
  const authenticate = async () => {
    setPending(true);
    setMessage("");
    try {
      if (account) {
        if (status !== "Synced" && !confirm("Some changes may still be on this device. Sign in here again to finish syncing. Sign out anyway?")) return;
        await logout();
      } else {
        sessionStorage.setItem("intentwise:signing-in", "1");
        await login();
      }
    } catch (error) {
      sessionStorage.removeItem("intentwise:signing-in");
      const code = (error as { code?: string }).code;
      setMessage(code === "android/no-account" ? "Add a Google account in your phone’s settings and try again."
        : code === "android/unavailable" ? "Check your connection and update Google Play services, then try again."
        : code === "auth/popup-blocked" ? "Allow pop-ups for IntentWise and try again."
        : code === "auth/popup-closed-by-user" ? "Sign-in cancelled. Your local journal is unchanged."
        : "Couldn’t connect to Google. Check your connection and try again.");
    } finally { setPending(false); }
  };
  const choose = async (item?: File) => {
    if (!item) return;
    setBackup(null);
    setMessage("");
    try {
      if (item.size > limit * 4) throw new Error();
      const parsed = JSON.parse(await item.text());
      if (parsed.format !== "intentwise-1") throw new Error();
      setBackup(readData(importData(emptyState(), parsed)));
    } catch { setMessage("Choose a valid IntentWise JSON backup. Nothing was imported."); }
  };
  const copy = (records: AppData) => {
    try {
      importJournal(records);
      if (records === guest) setGuest(null);
      if (records === backup) setBackup(null);
      setMessage("Import complete. Existing records were kept.");
    } catch { setMessage("Import failed. Check your connection, file and available storage."); }
  };
  return <>
    <button className="account-trigger" aria-label={account ? "Account · " + status : "Account and backups"}
      onClick={show} title={account ? status : "Account and backups"}>
      <Icon size={19}/><span>{account ? status : cloudEnabled ? "Sign in" : "Backups"}</span>
    </button>
    <dialog ref={dialog} aria-labelledby="account-title" className="account-dialog"
      onClose={() => { setMessage(""); setBackup(null); }}>
      <button className="dismiss" onClick={() => dialog.current?.close()} aria-label="Close account"><X size={19}/></button>
      <div className="eyebrow">INTENTWISE</div>
      <h2 id="account-title">{account ? "Your account" : cloudEnabled ? "Your journal, wherever you are" : "Your backups"}</h2>
      {account ? <>
        <strong>{account.email}</strong>
        <p role="status">{status}{status === "Offline" ? " · Changes will sync when you reconnect." :
          status === "Sync paused" ? " · Reload to retry. Changes are paused to protect your records." :
          status === "Storage full" ? " · The last change couldn’t be saved. Export a backup." : ""}</p>
        {problem && <button onClick={() => location.reload()}>Retry connection</button>}
        {guest && missingLocalEntries(guest) && <section>
          <strong>Local journal on this {android ? "phone" : "browser"}</strong>
          <p>{summary(guest)}</p>
          <p>Copy missing entries into this account? A separate local copy stays here after sign-out.</p>
          <button disabled={!canImport} onClick={() => copy(guest)}>Copy to my account</button>
        </section>}
      </> : <>
        {cloudEnabled && !unavailable && <>
          <p>Sync your time blocks, reflections and board across devices. You choose whether to copy existing entries.</p>
          <button className="connect" disabled={pending} onClick={authenticate}>{pending ? "Connecting…" : "Sign in with Google"}</button>
        </>}
        {packaged && !android && <p>Update Android System WebView in Google Play, then reopen IntentWise to enable sign-in.</p>}
        {unavailable && <p>Account services couldn’t load. Reload to try again.</p>}
        <p>Your local journal stays {packaged ? "on this phone" : "in this browser"}.</p>
      </>}
      <section>
        <strong>Journal backup</strong>
        <p>JSON files contain personal entries in plain text. Keep them private.</p>
        <div className="file-actions">
          <button disabled={packaged && !android} onClick={download}><Download size={15}/> Export</button>
          <button disabled={!canImport} onClick={() => file.current?.click()}><Upload size={15}/> Import file</button>
        </div>
        <input ref={file} hidden type="file" accept=".json,application/json" onChange={e => { void choose(e.target.files?.[0]); e.target.value = ""; }}/>
        {backup && <>
          <p>{summary(backup)}</p><p>Add missing records to {account?.email ?? (android ? "this phone" : "this browser")}? Existing records will be kept.</p>
          <button disabled={!canImport} onClick={() => copy(backup)}>Confirm import</button>
        </>}
      </section>
      <div className="policy-links">
        <a href="https://intent-wise-silk.vercel.app/privacy.html">Privacy policy</a>
        <a href="https://intent-wise-silk.vercel.app/delete-account.html">Request account deletion</a>
      </div>
      {message && <p role="status">{message}</p>}
      {account && <button className="signout" disabled={pending} onClick={authenticate}>Sign out</button>}
    </dialog>
  </>;
}
