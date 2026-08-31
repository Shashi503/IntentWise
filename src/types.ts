export type TimeBlock = {
  id: string;
  startTime: string;
  endTime: string | null;
  durationMinutes: number | null;
  currentSituation: string;
  intent: string;
  whatHappened: string;
  executionScore: number | null;
  lostPointsReason: string;
  taskId?: string | null;
};

export type NewBlock = Pick<TimeBlock, "currentSituation" | "intent" | "taskId">;

export type TaskStatus = "todo" | "in_progress" | "done";
export type KanbanTask = { id: string; categoryId: string; title: string; status: TaskStatus; createdAt: string; completedAt?: string | null };
export type TaskCategory = { id: string; name: string };
