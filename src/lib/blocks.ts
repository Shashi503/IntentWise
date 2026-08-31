import type { TimeBlock } from "../types";

const KEY = "intent-time-blocks-v2";
const read = (): TimeBlock[] => JSON.parse(localStorage.getItem(KEY) || "[]");
const write = (blocks: TimeBlock[]) => localStorage.setItem(KEY, JSON.stringify(blocks));

export const blocksStore = {
  list: () => read().sort((a, b) => b.startTime.localeCompare(a.startTime)),
  start(newBlock: Pick<TimeBlock, "currentSituation" | "intent" | "taskId">, closing?: Pick<TimeBlock, "whatHappened" | "executionScore" | "lostPointsReason">) {
    const now = new Date();
    const blocks = read();
    const open = blocks.find(block => !block.endTime);
    if (open && closing) {
      open.endTime = now.toISOString();
      open.durationMinutes = Math.max(1, Math.round((now.getTime() - new Date(open.startTime).getTime()) / 60000));
      open.whatHappened = closing.whatHappened.trim();
      open.executionScore = closing.executionScore;
      open.lostPointsReason = closing.lostPointsReason.trim();
    }
    blocks.push({ id: crypto.randomUUID(), startTime: now.toISOString(), endTime: null, durationMinutes: null, currentSituation: newBlock.currentSituation.trim(), intent: newBlock.intent.trim(), whatHappened: "", executionScore: null, lostPointsReason: "", taskId: newBlock.taskId || null });
    write(blocks); return blocksStore.list();
  },
  remove(id: string) { write(read().filter(block => block.id !== id)); return blocksStore.list(); }
};
