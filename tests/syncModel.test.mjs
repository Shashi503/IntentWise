// node --experimental-strip-types --test tests/syncModel.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyState, importData, mergeStates, parseState, readData, sameState, updateState,
} from "../src/lib/syncModel.ts";

const start = "2026-11-01T16:00:00.000Z";
const later = "2026-11-01T17:00:00.000Z";
const category = { id: "work", name: "Work" };
const task = { id: "t", categoryId: "work", status: "todo", title: "Prepare talk", createdAt: start };
const open = {
  id: "a", startTime: start, endTime: null, durationMinutes: null,
  currentSituation: "At home", intent: "Plan", whatHappened: "",
  executionScore: null, lostPointsReason: "", taskId: "t",
};
const finished = {
  ...open, endTime: later, durationMinutes: 60, whatHappened: "I wrote an outline.", executionScore: 9,
};
const legacy = { categories: [category], tasks: [task], blocks: [open] };
const initial = importData(emptyState(), legacy);

test("legacy import is non-destructive, repeatable and supplies mutable copies", () => {
  assert.deepEqual(readData(initial), legacy);
  assert.deepEqual(importData(initial, legacy), initial);
  const copy = readData(initial);
  copy.categories[0].name = "Other";
  copy.tasks[0].title = "Title";
  copy.blocks[0].intent = "Changed";
  assert.deepEqual(readData(initial), legacy);
  assert.deepEqual(updateState(initial, readData(initial)), initial);
});

test("legacy import leaves records that are newer, unrelated or deliberately deleted alone", () => {
  const cloud = updateState(initial, {
    tasks: [],
    categories: [category, { id: "home", name: "Home" }],
    blocks: [finished],
  });
  const imported = importData(cloud, { ...legacy, tasks: [task, { ...task, id: "t2" }] });
  assert.deepEqual(readData(imported), {
    categories: readData(cloud).categories, blocks: [finished], tasks: [{ ...task, id: "t2" }],
  });
});

test("moving and renaming the same task on different devices preserve both edits", () => {
  const laptop = updateState(initial, { tasks: [{ ...task, status: "done", completedAt: later }] }, 100);
  const phone = updateState(initial, { tasks: [{ ...task, title: "Prepare keynote" }] }, 200);
  const merged = mergeStates(laptop, phone);
  assert.deepEqual(readData(merged), {
    ...legacy, tasks: [{ ...task, title: "Prepare keynote", status: "done", completedAt: later }],
  });
  assert.deepEqual(merged, mergeStates(phone, laptop));
  const slow = updateState(merged, { tasks: [{ ...task, title: "Revised" }] }, 10);
  assert.deepEqual(mergeStates(merged, slow), slow);
});

test("newest open is first and concurrent work remains visible without invented scores", () => {
  const second = { ...open, id: "b", startTime: later };
  const remote = updateState(emptyState(), { blocks: [second] }, 100);
  assert.deepEqual(readData(mergeStates(initial, remote)).blocks, [second, open]);
  const closed = updateState(initial, { blocks: [finished] }, 10);
  assert.deepEqual(readData(mergeStates(closed, remote)).blocks, [second, finished]);
  const duplicate = updateState(emptyState(), { blocks: [open] }, 200);
  assert.deepEqual(readData(mergeStates(duplicate, closed)).blocks, [finished]);
});

test("deleted rows cannot return from stale devices even when edited offline", () => {
  const deleted = updateState(initial, { tasks: [], blocks: [] }, 100);
  const remote = updateState(initial, { tasks: [{ ...task, title: "Rename" }], blocks: [finished] }, 500);
  assert.deepEqual(mergeStates(deleted, remote), deleted);
  assert.deepEqual(mergeStates(remote, deleted), deleted);
  assert.equal(JSON.stringify(deleted).includes(open.currentSituation), false);
  assert.equal(JSON.stringify(deleted).includes(task.title), false);
});

test("deleting a category cascades to new offline children but keeps historical time blocks", () => {
  const removed = updateState(initial, { categories: [], tasks: [] }, 200);
  const removedAgain = updateState(initial, { categories: [] }, 500);
  const added = updateState(initial, { tasks: [task, { ...task, id: "second" }] }, 300);
  const result = mergeStates(removed, added);
  assert.deepEqual(readData(result), { categories: [], tasks: [], blocks: [open] });
  assert.deepEqual(mergeStates(result, removedAgain), mergeStates(added, mergeStates(removed, removedAgain)));
  assert.deepEqual(mergeStates(result, added), result);
});

test("independent edits converge regardless of merge order, including ties and repeated delivery", () => {
  const replicas = ["a", "b", "c"].map((suffix, i) => updateState(initial, {
    tasks: [{ ...task, title: suffix, status: ["todo", "in_progress", "done"][i] }, { ...task, id: suffix }],
    categories: [{ ...category, name: suffix }, { id: suffix, name: suffix }],
    blocks: [open, { ...open, id: suffix + "2" }],
  }, 100));
  const [a, b, c] = replicas;
  const expected = mergeStates(mergeStates(a, b), c);
  for (const order of [[a, b, c], [b, c, a], [c, a, b], [a, c, b], [c, b, a], [b, a, c]]) {
    const merged = order.reduce(mergeStates);
    assert.deepEqual(merged, expected);
    assert.ok(sameState(merged, expected));
    assert.ok(sameState(merged, order.reduce(mergeStates, merged)));
  }
  assert.equal(readData(expected).tasks.length, 4);
  assert.equal(readData(expected).categories.length, 4);
  assert.equal(readData(expected).blocks.length, 4);
});

test("database key reordering never prompts a needless write", () => {
  const reversed = JSON.parse(JSON.stringify(initial), (_, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).reverse()) : v);
  const decoded = parseState(reversed);
  assert.ok(sameState(initial, decoded));
  assert.ok(sameState(decoded, updateState(decoded, readData(decoded))));
});

test("rejects incompatible, duplicate, malformed and orphaned data before applying", () => {
  for (const mutation of [
    state => state.version++,
    state => state.tasks.push(state.tasks[0]),
    state => state.tasks[0].value.status = "invalid",
    state => state.tasks[0].value.id = "different",
    state => state.tasks[0].value.createdAt = "not a date",
    state => state.tasks[0].value.categoryId = "missing",
    state => state.tasks[0].titleAt = -1,
    state => state.categories[0].value.name = 5,
    state => state.blocks[0].value.startTime = "x",
    state => state.blocks[0].value.executionScore = 11,
    state => state.blocks[0].value.endTime = 0,
    state => state.blocks[0].value.intent = {},
    state => state.blocks[0].at = Infinity,
    state => delete state.blocks,
  ]) {
    const copy = structuredClone(initial);
    mutation(copy);
    assert.throws(() => parseState(copy), /Invalid IntentWise/);
  }
  assert.throws(() => importData(initial, { ...legacy, blocks: [{}] }));
  assert.throws(() => updateState(initial, { tasks: [task, task] }));
  assert.deepEqual(readData(initial), legacy);
});
