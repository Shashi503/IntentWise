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
};

export type NewBlock = Pick<TimeBlock, "currentSituation" | "intent">;
