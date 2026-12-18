import type { KanbanTask, TaskCategory, TimeBlock } from "../types";

export type AppData = { blocks: TimeBlock[]; categories: TaskCategory[]; tasks: KanbanTask[] };

// IDs are never reused. A tombstone retains no user text, and always beats
// stale edits, including edits made on a device with a fast clock.
type Row<T> = { id: string; order: number; at: number; value: T | null };
type TaskRow = Row<KanbanTask> & { titleAt: number };
export type SyncState = {
  version: 1;
  blocks: Row<TimeBlock>[];
  categories: Row<TaskCategory>[];
  tasks: TaskRow[];
};

export function emptyState(): SyncState {
  return { version: 1, blocks: [], categories: [], tasks: [] };
}

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error("Invalid IntentWise data. Sync stopped to protect your existing records.");
}

function object(value: unknown): asserts value is Record<string, unknown> {
  check(value && typeof value === "object" && !Array.isArray(value));
}

function id(value: unknown): asserts value is string {
  check(typeof value === "string" && value.length && !(value in Object.prototype));
}

function clock(value: unknown): asserts value is number {
  check(typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

function date(value: unknown): asserts value is string {
  check(typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value)));
}

// Reconstruct in a known field order: JSON databases may reorder object keys.
function category(item: unknown): TaskCategory {
  object(item);
  const { id: key, name } = item;
  id(key);
  check(typeof name === "string");
  return { id: key, name };
}

function task(item: unknown): KanbanTask {
  object(item);
  const { id: key, categoryId, title, status, createdAt, completedAt } = item;
  id(key);
  id(categoryId);
  check(typeof title === "string" && (status === "todo" || status === "in_progress" || status === "done"));
  date(createdAt);
  if (completedAt != null) date(completedAt);
  return { id: key, categoryId, title, status, createdAt,
    ...(completedAt === undefined ? {} : { completedAt }) };
}

function block(item: unknown): TimeBlock {
  object(item);
  const { id: key, startTime, endTime, durationMinutes, currentSituation, intent,
    whatHappened, executionScore, lostPointsReason, taskId } = item;
  id(key);
  date(startTime);
  if (endTime !== null) date(endTime);
  if (durationMinutes !== null) clock(durationMinutes);
  if (taskId != null) id(taskId);
  check(typeof currentSituation === "string" && typeof intent === "string" &&
    typeof whatHappened === "string" && typeof lostPointsReason === "string");
  check(executionScore === null || (typeof executionScore === "number" &&
    Number.isInteger(executionScore) && executionScore >= 0 && executionScore <= 10));
  return { id: key, startTime, endTime, durationMinutes, currentSituation, intent,
    whatHappened, executionScore, lostPointsReason, ...(taskId === undefined ? {} : { taskId }) };
}

function unique<T extends { id: string }>(values: unknown, parse: (v: unknown) => T): T[] {
  check(Array.isArray(values));
  const rows = values.map(parse);
  check(new Set(rows.map(row => row.id)).size === rows.length);
  return rows;
}

function parseRow<T extends { id: string }>(raw: unknown, parse: (v: unknown) => T): Row<T> {
  object(raw);
  const { id: key, order, at } = raw;
  id(key);
  clock(order);
  clock(at);
  const value = raw.value === null ? null : parse(raw.value);
  check(value === null || value.id === key);
  return { id: key, order, at, value };
}

function byOrder(a: { order: number; id: string }, b: { order: number; id: string }) {
  return a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function normalize(state: SyncState): SyncState {
  const parents = new Map(state.categories.map(row => [row.id, row]));
  const tasks = state.tasks.map(row => {
    if (!row.value) return row;
    const parent = parents.get(row.value.categoryId);
    check(parent);
    // Also cascade to tasks created offline while another device deleted the category.
    // A synthesized tombstone must be identical whichever deletion was seen first.
    return parent.value ? row : { ...row, value: null, at: 0, titleAt: 0 };
  });
  return { version: 1, blocks: state.blocks.sort(byOrder),
    categories: state.categories.sort(byOrder), tasks: tasks.sort(byOrder) };
}

export function parseState(raw: unknown): SyncState {
  object(raw);
  check(raw.version === 1);
  return normalize({
    version: 1,
    blocks: unique(raw.blocks, row => parseRow(row, block)),
    categories: unique(raw.categories, row => parseRow(row, category)),
    tasks: unique(raw.tasks, row => {
      object(row);
      clock(row.titleAt);
      return { ...parseRow(row, task), titleAt: row.titleAt };
    }),
  });
}

export function sameState(a: SyncState, b: SyncState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function copies<T>(rows: Row<T>[]): T[] {
  return rows.flatMap(row => row.value === null ? [] : [{ ...row.value }]);
}

export function readData(state: SyncState): AppData {
  // Keep both intentions if devices started separate blocks while offline.
  // The newest is active. Never invent a completion, score or reflection.
  const blocks = copies(state.blocks).sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime));
  return { blocks, categories: copies(state.categories), tasks: copies(state.tasks) };
}

function editRows<T extends { id: string }>(
  current: Row<T>[], input: T[] | undefined, parse: (v: unknown) => T,
  tick: () => number, importing: boolean,
): Row<T>[] {
  if (input === undefined) return [...current];
  const incoming = new Map(unique(input, parse).map(v => [v.id, v]));
  const rows = current.map(row => {
    const value = incoming.get(row.id) ?? null;
    incoming.delete(row.id);
    if (importing || !row.value || JSON.stringify(row.value) === JSON.stringify(value)) return row;
    return { ...row, at: tick(), value };
  });
  for (const value of incoming.values()) {
    const at = tick();
    rows.push({ id: value.id, order: at, at, value });
  }
  return rows;
}

function edit(state: SyncState, patch: Partial<AppData>, now: number, importing: boolean): SyncState {
  // After observing another device's clock, even a slow device must advance it.
  let next = now;
  if (!importing) {
    for (const row of [...state.blocks, ...state.categories, ...state.tasks]) next = Math.max(next, row.at + 1);
    for (const row of state.tasks) next = Math.max(next, row.titleAt + 1);
  }
  const tick = () => { clock(next); return next++; };
  const categories = editRows(state.categories, patch.categories, category, tick, importing);
  const tasks = editRows(state.tasks, patch.tasks, task, tick, importing).map((row, index) => {
    const old = state.tasks[index];
    if (row === old) return old;
    if (!old?.value || !row.value) return { ...row, titleAt: row.at };
    check(old.value.categoryId === row.value.categoryId && old.value.createdAt === row.value.createdAt);
    // Renaming on one device should not undo moving the task on another.
    const moved = old.value.status !== row.value.status || old.value.completedAt !== row.value.completedAt;
    return { ...row, at: moved ? row.at : old.at,
      titleAt: old.value.title !== row.value.title ? row.at : old.titleAt };
  });
  const blocks = editRows(state.blocks, patch.blocks, block, tick, importing);
  return normalize({ version: 1, categories, tasks, blocks });
}

// A supplied collection replaces its previous contents. Omitted collections are untouched.
export function updateState(state: SyncState, patch: Partial<AppData>, now = Date.now()): SyncState {
  return edit(state, patch, now, false);
}

export function importData(state: SyncState, legacy: AppData): SyncState {
  object(legacy);
  check(Array.isArray(legacy.categories) && Array.isArray(legacy.tasks) && Array.isArray(legacy.blocks));
  // Small, deterministic clocks for legacy rows, never newer than real edits.
  return edit(state, legacy, 1, true);
}

function later<T>(a: Row<T>, b: Row<T>): Row<T> {
  if (a.value === null && b.value !== null) return a;
  if (b.value === null && a.value !== null) return b;
  if (a.at !== b.at) return a.at > b.at ? a : b;
  // Stable tie-breaker for simultaneous writes, independent of locale and merge direction.
  return JSON.stringify(a.value) > JSON.stringify(b.value) ? a : b;
}

function mergeTask(a: TaskRow, b: TaskRow): TaskRow {
  if (!a.value || !b.value) {
    const deleted = later(a, b);
    return { ...deleted, titleAt: deleted.at };
  }
  const newer = later({ ...a, value: { ...a.value, title: "" } }, { ...b, value: { ...b.value, title: "" } });
  const title = a.titleAt > b.titleAt || (a.titleAt === b.titleAt && a.value.title > b.value.title)
    ? a.value.title : b.value.title;
  return { ...newer, value: { ...newer.value!, title }, titleAt: Math.max(a.titleAt, b.titleAt) };
}

function mergeBlock(a: Row<TimeBlock>, b: Row<TimeBlock>): Row<TimeBlock> {
  // The app cannot reopen a closed block. Prefer its reflection to an open
  // copy independently imported from another device.
  if (a.value && b.value && Boolean(a.value.endTime) !== Boolean(b.value.endTime)) {
    return a.value.endTime ? a : b;
  }
  return later(a, b);
}

function mergeRows<R extends { id: string; order: number }>(a: R[], b: R[], combine: (x: R, y: R) => R) {
  const rows = new Map(a.map(row => [row.id, row]));
  for (const row of b) {
    const other = rows.get(row.id);
    rows.set(row.id, other ? { ...combine(other, row), order: Math.min(row.order, other.order) } : row);
  }
  return [...rows.values()];
}

export function mergeStates(a: SyncState, b: SyncState): SyncState {
  return normalize({
    version: 1,
    blocks: mergeRows(a.blocks, b.blocks, mergeBlock),
    categories: mergeRows(a.categories, b.categories, later),
    tasks: mergeRows(a.tasks, b.tasks, mergeTask),
  });
}
