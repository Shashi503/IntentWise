import type { TimeBlock } from "../types";

import { data, saveData } from "./journal";
import { moveTask } from "./tasks";

const read = () => data().blocks.sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime));

export const blocksStore = {
  list: read,
  start(newBlock: Pick<TimeBlock, "currentSituation" | "intent" | "taskId">, expected: string | undefined, completed: boolean, closing?: Pick<TimeBlock, "whatHappened" | "executionScore" | "lostPointsReason">) {
    const now = new Date();
    const journal = data();
    const blocks = journal.blocks.sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime));
    const open = blocks.find(block => !block.endTime);
    if (open?.id !== expected) throw new Error("Your active block changed on another device. Check the timeline before saving.");
    if (newBlock.taskId && !journal.tasks.some(t => t.id === newBlock.taskId)) {
      throw new Error("The selected task has been removed. Choose another task or edit your intent.");
    }
    if (open?.taskId) moveTask(journal, open.taskId, completed ? "done" : "in_progress");
    if (newBlock.taskId) moveTask(journal, newBlock.taskId, "in_progress");
    if (open && closing) {
      open.endTime = now.toISOString();
      open.durationMinutes = Math.max(1, Math.round((now.getTime() - new Date(open.startTime).getTime()) / 60000));
      open.whatHappened = closing.whatHappened.trim();
      open.executionScore = closing.executionScore;
      open.lostPointsReason = closing.lostPointsReason.trim();
    }
    blocks.push({ id: crypto.randomUUID(), startTime: now.toISOString(), endTime: null, durationMinutes: null, currentSituation: newBlock.currentSituation.trim(), intent: newBlock.intent.trim(), whatHappened: "", executionScore: null, lostPointsReason: "", taskId: newBlock.taskId || null });
    saveData(journal); return blocksStore.list();
  },
  endUnscored(id: string) {
    const blocks = read();
    const block = blocks.find(item => item.id === id && !item.endTime);
    if (!block) return;
    block.endTime = new Date().toISOString();
    block.durationMinutes = Math.max(1, Math.round((Date.now() - Date.parse(block.startTime)) / 60000));
    saveData({ blocks });
  },
  remove(id: string) { saveData({ blocks: read().filter(block => block.id !== id) }); return blocksStore.list(); }
};
