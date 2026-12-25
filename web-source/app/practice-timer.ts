// The header's practice timer.
//
// Only its start time is stored, so the running time is always "now minus
// start": it stays right when ticks are throttled, and it carries on when the
// page or the app closes. `seenAt` is the last moment Bocal was open with the
// timer running, so a timer nobody stopped ends there instead of logging the
// night.
import { PRACTICE_TIMER_LABEL, recordPracticeActivity } from "./practice-data";
import { PRACTICE_TIMER_STORAGE_KEY } from "./storage-keys";

export type PracticeTimer = { startedAt: number; seenAt: number };

/** Up to this long, a timer keeps running while Bocal is closed. */
export const TIMER_UNATTENDED_LIMIT_MS = 4 * 60 * 60 * 1000;
/** A shorter gap than this between looks is not "closed". */
const TIMER_GAP_MS = 10 * 60 * 1000;

export type PracticeTimerStatus = { running: true; seconds: number } | { running: false; endedAt: number };

export function practiceTimerStatus(timer: PracticeTimer, now: number): PracticeTimerStatus {
  if (now - timer.startedAt > TIMER_UNATTENDED_LIMIT_MS && now - timer.seenAt > TIMER_GAP_MS) {
    return { running: false, endedAt: Math.max(timer.startedAt, timer.seenAt) };
  }
  return { running: true, seconds: Math.max(0, Math.floor((now - timer.startedAt) / 1000)) };
}

export function parsePracticeTimer(raw: string | null | undefined): PracticeTimer | null {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<PracticeTimer> | null;
    const startedAt = value?.startedAt;
    if (typeof startedAt !== "number" || !Number.isFinite(startedAt) || startedAt <= 0) return null;
    const seenAt = value?.seenAt;
    return { startedAt, seenAt: typeof seenAt === "number" && Number.isFinite(seenAt) ? Math.max(startedAt, seenAt) : startedAt };
  } catch {
    return null;
  }
}

export function loadPracticeTimer(): PracticeTimer | null {
  try {
    return parsePracticeTimer(localStorage.getItem(PRACTICE_TIMER_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function savePracticeTimer(timer: PracticeTimer) {
  try {
    localStorage.setItem(PRACTICE_TIMER_STORAGE_KEY, JSON.stringify(timer));
  } catch {
    // The timer still runs for this visit.
  }
}

/** Stops the timer and logs its time as practice. */
export function finishPracticeTimer(timer: PracticeTimer, endedAt: number) {
  try {
    localStorage.removeItem(PRACTICE_TIMER_STORAGE_KEY);
  } catch {
    // Without storage there is nothing to clear.
  }
  const seconds = Math.round((endedAt - timer.startedAt) / 1000);
  if (seconds < 1) return;
  recordPracticeActivity({
    id: `timer-${new Date(timer.startedAt).toISOString()}`,
    type: "session",
    capturedAt: new Date(endedAt).toISOString(),
    seconds,
    label: PRACTICE_TIMER_LABEL,
  });
}
