import { emptyState, importData, mergeStates, parseState, readData, sameState, updateState } from "./syncModel";
import type { AppData, SyncState } from "./syncModel";

const blocksKey = "intent-time-blocks-v2";
const tasksKey = "intent-kanban-v1";
export const limit = 2_000_000;

export function localJournal(): AppData {
  const blocks = JSON.parse(localStorage.getItem(blocksKey) ?? "[]");
  const { categories, tasks } = JSON.parse(localStorage.getItem(tasksKey) ?? '{"categories":[],"tasks":[]}');
  return { blocks, categories, tasks };
}

export function decodeJournal(value: unknown) {
  if (value === null) return emptyState();
  if (typeof value !== "string") throw new Error("Invalid snapshot");
  return parseState(JSON.parse(value));
}

export type Account = { uid: string; email: string; project: string };
type Status = "Local only" | "Connecting" | "Syncing" | "Synced" | "Offline" | "Sync paused" | "Storage full";
type Snapshot = { account: Account | null; status: Status; ready: boolean; revision: number };

let current: Snapshot = { account: null, status: "Local only", ready: false, revision: 0 };
let state = emptyState();
let cacheKey = "";
let observed: SyncState | undefined;
let connected = false;
let flushing = false;
let blocked = false;
let epoch = 0;
let send: ((value: SyncState) => Promise<SyncState>) | undefined;
let detach: (() => void) | undefined;
const listeners = new Set<() => void>();
export const snapshot = () => current;
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify(status: Status, refresh = false) {
  if (!refresh && status === current.status && current.ready === !!observed) return;
  current = { ...current, status, ready: !!observed, revision: current.revision + Number(refresh) };
  listeners.forEach(fn => fn());
}

export function data(): AppData {
  return current.account ? readData(state) : localJournal();
}

// Do not keep prompting to copy the same local records after a successful import.
export function missingLocalEntries(records: AppData) {
  return (["blocks", "categories", "tasks"] as const).some(key => {
    const known = new Set(state[key].map(row => row.id));
    return records[key].some(item => !known.has(item.id));
  });
}

function persist(value: SyncState) {
  const raw = JSON.stringify(value);
  if (raw.length > limit) throw new Error("Journal is too large");
  localStorage.setItem(cacheKey, raw);
  state = value;
}

function failure() {
  blocked = true;
  notify("Sync paused");
}

function receive(remote: SyncState) {
  if (blocked) return;
  const next = mergeStates(state, remote);
  const changed = !sameState(next, state);
  if (changed) persist(next);
  observed = remote;
  notify(!connected ? "Offline" : sameState(state, remote) ? "Synced" : "Syncing", changed);
  void flush();
}

async function flush() {
  if (!send || !observed || !connected || flushing || blocked) return;
  if (sameState(observed, state)) { notify("Synced"); return; }
  flushing = true;
  const generation = epoch;
  notify("Syncing");
  try {
    const confirmed = await send(state);
    if (epoch === generation) receive(confirmed);
  } catch (error) {
    if (epoch === generation) {
      // RTDB cancels sent transactions on disconnect, even if another device
      // already saw the write. Re-merge the saved local copy on reconnect.
      if (error instanceof Error && error.message === "disconnect") notify("Offline");
      else failure();
    }
  } finally {
    if (epoch === generation) {
      flushing = false;
      if (!blocked && !sameState(state, observed)) void flush();
    }
  }
}

export type Transport = {
  watch: (onData: (state: SyncState) => void, onConnection: (online: boolean) => void, onError: () => void) => () => void;
  commit: (local: SyncState) => Promise<SyncState>;
};

export function switchJournal(account: Account | null, transport?: Transport) {
  const generation = ++epoch;
  detach?.();
  detach = undefined;
  observed = undefined;
  send = undefined;
  connected = flushing = blocked = false;
  state = emptyState();
  current = { ...current, account };
  if (!account || !transport) { notify("Local only", true); return; }
  cacheKey = 'intentwise:v1:' + account.project + ':' + account.uid;
  try {
    state = decodeJournal(localStorage.getItem(cacheKey));
    send = transport.commit;
    notify("Connecting", true);
    detach = transport.watch(remote => {
      if (epoch !== generation) return;
      try { receive(remote); } catch { failure(); }
    }, online => {
      if (epoch !== generation || blocked) return;
      connected = online;
      notify(online ? "Connecting" : "Offline");
      if (online) void flush();
    }, () => { if (epoch === generation) failure(); });
  } catch {
    blocked = true;
    notify("Sync paused", true);
  }
}

function saveAccount(next: SyncState) {
  if (blocked) {
    window.alert("This change was not saved. Sync is paused. Reload and try again.");
    throw new Error("Sync paused");
  }
  try { persist(next); }
  catch { notify("Storage full"); throw new Error("Storage full. Export your journal before making more changes."); }
  notify(connected && observed ? "Syncing" : current.status, true);
  void flush();
}

export function saveData(patch: Partial<AppData>) {
  if (current.account) return saveAccount(updateState(state, patch));
  if (patch.blocks) localStorage.setItem(blocksKey, JSON.stringify(patch.blocks));
  if (patch.categories && patch.tasks) localStorage.setItem(tasksKey, JSON.stringify({ categories: patch.categories, tasks: patch.tasks }));
  notify("Local only", true);
}

export function importJournal(records: AppData) {
  if (current.account) {
    if (!observed) throw new Error("Connect to sync first.");
    saveAccount(importData(state, records));
  } else {
    const original = importData(emptyState(), localJournal());
    saveData(readData(importData(original, records)));
  }
}

window.addEventListener("storage", event => {
  if (!current.account) {
    if (event.key === blocksKey || event.key === tasksKey) notify("Local only", true);
  } else if (event.key === cacheKey && event.newValue && !blocked) {
    try {
      const other = decodeJournal(event.newValue);
      const next = mergeStates(state, other);
      if (!sameState(next, state)) {
        state = next;
        if (!sameState(other, next)) persist(next);
        notify("Syncing", true);
        if (!connected) notify("Offline");
        void flush();
      }
    } catch { failure(); }
  }
});
