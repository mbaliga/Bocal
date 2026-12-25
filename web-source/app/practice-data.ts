import { reportRuntimeStatus } from "./runtime-status";
import { PRACTICE_HISTORY_STORAGE_KEY, SESSIONS_STORAGE_KEY } from "./storage-keys";

export const PRACTICE_ACTIVITY_STORAGE_KEY = "bocal-practice-activity-v1";
export const SONG_WISHLIST_STORAGE_KEY = "bocal-song-wishlist-v1";
export const COMPLETED_PRACTICE_STORAGE_KEY = "bocal-completed-practice-v1";

export type PracticeActivityType = "tuning" | "fingering" | "rhythm" | "chords" | "analysis" | "repertoire" | "session" | "vocal";

/** A stretch of practice inside an activity, as [start, end] seconds relative to its `capturedAt` (so both are zero or less). */
export type PracticeStretch = [number, number];

export type PracticeActivity = {
  id: string;
  /** When the activity ended. */
  capturedAt: string;
  /** Seconds actually practised. */
  seconds: number;
  type: PracticeActivityType;
  /** Where those seconds fell, when they were not one unbroken run up to `capturedAt`. */
  stretches?: PracticeStretch[];
  instrumentId?: string;
  notes?: string[];
  label?: string;
};

export type SongWish = {
  id: string;
  title: string;
  addedAt: string;
  status: "wishlist" | "studying";
  instrumentId?: string;
  progress?: number;
  updatedAt?: string;
};

/** The practice log keeps this many entries in full; older ones become daily totals. */
export const MAX_DETAILED_ACTIVITIES = 360;

/** Entries that left the detailed log, as one total per local day. */
export type PracticeHistoryDay = { seconds: number; entries: number; types: Partial<Record<PracticeActivityType, number>> };
export type PracticeHistory = Record<string, PracticeHistoryDay>;

/** One run of the header timer as versions before 25 December 2026 stored it (`bocal-sessions`). Read once, by importTimerSessions. */
export type SessionRecord = { date: string; seconds: number; note?: string };

/** `bocal-sessions`: hand-edited or corrupt data must never reach a `.reduce` over it, so anything short of a plain array of {date, seconds} is dropped rather than trusted. */
export function parseSessions(raw: string | null | undefined): SessionRecord[] {
  try {
    const parsed = JSON.parse(raw ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is SessionRecord =>
      Boolean(item) && typeof item === "object" && typeof item.date === "string" && typeof item.seconds === "number" && Number.isFinite(item.seconds));
  } catch {
    return [];
  }
}

/** What a run of the header timer is called in the practice log. */
export const PRACTICE_TIMER_LABEL = "Practice timer";

const ACTIVITY_TYPES = new Set<PracticeActivityType>(["tuning", "fingering", "rhythm", "chords", "analysis", "repertoire", "session", "vocal"]);

function isActivity(value: unknown): value is PracticeActivity {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<PracticeActivity>;
  return typeof candidate.id === "string"
    && typeof candidate.capturedAt === "string"
    && typeof candidate.seconds === "number"
    && typeof candidate.type === "string"
    && ACTIVITY_TYPES.has(candidate.type as PracticeActivityType);
}

export function parsePracticeActivities(raw: string | null | undefined): PracticeActivity[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isActivity) : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Time: every total below counts a minute once, however many tools ran in it
// ---------------------------------------------------------------------------

/** [start, end] in epoch milliseconds. */
type Span = [number, number];

/** Local calendar day, YYYY-MM-DD. */
export function practiceDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function isStretch(value: unknown): value is PracticeStretch {
  return Array.isArray(value) && value.length === 2 && value.every((edge) => typeof edge === "number" && Number.isFinite(edge)) && value[0] < value[1] && value[1] <= 0;
}

function spansOf(activity: Pick<PracticeActivity, "capturedAt" | "seconds" | "stretches">): Span[] {
  const endMs = Date.parse(activity.capturedAt);
  if (!Number.isFinite(endMs)) return [];
  const stretches = Array.isArray(activity.stretches) ? activity.stretches.filter(isStretch) : [];
  if (stretches.length) return stretches.map(([start, end]): Span => [endMs + start * 1000, endMs + end * 1000]);
  return activity.seconds > 0 && Number.isFinite(activity.seconds) ? [[endMs - activity.seconds * 1000, endMs]] : [];
}

function mergeSpans(spans: Span[]): Span[] {
  const merged: Span[] = [];
  for (const [start, end] of [...spans].sort((left, right) => left[0] - right[0])) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** The parts of `spans` that no span in `covered` overlaps. */
function uncoveredSpans(spans: Span[], covered: Span[]): Span[] {
  let left = mergeSpans(spans);
  for (const [coverStart, coverEnd] of covered) {
    left = left.flatMap(([start, end]): Span[] => {
      if (coverEnd <= start || coverStart >= end) return [[start, end]];
      const parts: Span[] = [];
      if (coverStart > start) parts.push([start, coverStart]);
      if (coverEnd < end) parts.push([coverEnd, end]);
      return parts;
    });
  }
  return left;
}

/** Seconds per local day. A span across midnight counts on both days. */
function spanSecondsByDay(spans: Span[]): Map<string, number> {
  const days = new Map<string, number>();
  for (const [start, end] of spans) {
    let from = start;
    while (from < end) {
      const day = new Date(from);
      const to = Math.min(end, new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime());
      const key = practiceDayKey(day);
      days.set(key, (days.get(key) ?? 0) + (to - from) / 1000);
      from = to;
    }
  }
  return days;
}

/** Seconds practised on each local day, optionally for one type of activity. Activities that ran at the same time count once. */
export function practiceSecondsByDay(activities: PracticeActivity[], history: PracticeHistory = {}, type?: PracticeActivityType): Map<string, number> {
  const chosen = type ? activities.filter((activity) => activity.type === type) : activities;
  const days = spanSecondsByDay(mergeSpans(chosen.flatMap(spansOf)));
  for (const [key, day] of Object.entries(history)) {
    const seconds = type ? day.types[type] ?? 0 : day.seconds;
    if (seconds > 0) days.set(key, (days.get(key) ?? 0) + seconds);
  }
  return days;
}

/** Extends the last [start, end] run to `now`, or opens a new one after a pause longer than `pauseMs`. Any one clock, in milliseconds. */
export function extendRuns(runs: [number, number][], now: number, pauseMs: number) {
  const last = runs[runs.length - 1];
  if (last && now - last[1] <= pauseMs) last[1] = now;
  else runs.push([now, now]);
}

/** Runs on any millisecond clock, as stretches relative to `now` on that clock. */
export function stretchesBefore(runs: readonly (readonly [number, number])[], now: number): PracticeStretch[] {
  return runs.map(([start, end]): PracticeStretch => [Math.round((start - now) / 100) / 10, Math.min(0, Math.round((end - now) / 100) / 10)]).filter(isStretch);
}

export function parsePracticeHistory(raw: string | null | undefined): PracticeHistory {
  const history: PracticeHistory = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "null");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return history;
    for (const [key, value] of Object.entries(parsed as Record<string, Partial<PracticeHistoryDay> | null>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !value || typeof value !== "object") continue;
      const seconds = Number(value.seconds);
      if (!Number.isFinite(seconds) || seconds < 0) continue;
      const types: PracticeHistoryDay["types"] = {};
      for (const type of ACTIVITY_TYPES) {
        const typeSeconds = Number(value.types?.[type]);
        if (Number.isFinite(typeSeconds) && typeSeconds > 0) types[type] = typeSeconds;
      }
      const entries = Number(value.entries);
      history[key] = { seconds, entries: Number.isFinite(entries) && entries > 0 ? Math.round(entries) : 1, types };
    }
  } catch {
    // Unreadable totals count as none.
  }
  return history;
}

/** Adds `older` entries to the daily totals: only the time that neither `kept` nor another older entry already covers. */
function foldIntoHistory(history: PracticeHistory, older: PracticeActivity[], kept: PracticeActivity[]): PracticeHistory {
  const next: PracticeHistory = { ...history };
  const rest = [...kept];
  for (const activity of older) {
    const spans = spansOf(activity);
    const total = spanSecondsByDay(uncoveredSpans(spans, mergeSpans(rest.flatMap(spansOf))));
    const ofType = spanSecondsByDay(uncoveredSpans(spans, mergeSpans(rest.filter((other) => other.type === activity.type).flatMap(spansOf))));
    rest.push(activity);
    const captured = new Date(activity.capturedAt);
    if (!Number.isFinite(captured.getTime())) continue;
    const capturedDay = practiceDayKey(captured);
    for (const key of new Set([capturedDay, ...total.keys(), ...ofType.keys()])) {
      const day = next[key] ?? { seconds: 0, entries: 0, types: {} };
      const typeSeconds = (day.types[activity.type] ?? 0) + (ofType.get(key) ?? 0);
      next[key] = {
        seconds: day.seconds + (total.get(key) ?? 0),
        entries: day.entries + (key === capturedDay ? 1 : 0),
        types: typeSeconds > 0 ? { ...day.types, [activity.type]: typeSeconds } : day.types,
      };
    }
  }
  return next;
}

/** The log and its older daily totals, ready to store: at most MAX_DETAILED_ACTIVITIES entries, the rest as totals. */
export function trimPracticeLog(activities: PracticeActivity[], history: PracticeHistory): { activities: PracticeActivity[]; history: PracticeHistory } {
  if (activities.length <= MAX_DETAILED_ACTIVITIES) return { activities, history };
  const kept = activities.slice(0, MAX_DETAILED_ACTIVITIES);
  return { activities: kept, history: foldIntoHistory(history, activities.slice(MAX_DETAILED_ACTIVITIES), kept) };
}

/** Stores the log. Both keys change together: if the second write fails, the first is put back. Throws when storage refuses. */
function storePracticeLog(activities: PracticeActivity[]) {
  const before = localStorage.getItem(PRACTICE_HISTORY_STORAGE_KEY);
  const next = trimPracticeLog(activities, parsePracticeHistory(before));
  if (next.activities !== activities) localStorage.setItem(PRACTICE_HISTORY_STORAGE_KEY, JSON.stringify(next.history));
  try {
    localStorage.setItem(PRACTICE_ACTIVITY_STORAGE_KEY, JSON.stringify(next.activities));
  } catch (error) {
    if (before === null) localStorage.removeItem(PRACTICE_HISTORY_STORAGE_KEY);
    else localStorage.setItem(PRACTICE_HISTORY_STORAGE_KEY, before);
    throw error;
  }
}

/** Every logged activity is a practice session that has just ended: `capturedAt` is its end
 * and `seconds` its length. This turns it into the start/end times (epoch ms) that the Android
 * host's rhythm feed takes, or null for an empty or undated entry. */
export function practiceSpanForHost(entry: Pick<PracticeActivity, "capturedAt" | "seconds">): { startMs: number; endMs: number } | null {
  const endMs = Date.parse(entry.capturedAt);
  if (!Number.isFinite(endMs) || !(entry.seconds > 0)) return null;
  return { startMs: Math.round(endMs - entry.seconds * 1000), endMs: Math.round(endMs) };
}

/** In the Android app, hand only those two times to the native rhythm feed (minutes and
 * sessions per hour, read on the phone by an app the person allows, such as Ebbflow).
 * Time that `logged` activities already cover was handed over with them, so only the
 * rest goes now, as one session. Nothing else about the activity leaves the page.
 * A no-op in a browser. */
function shareEndedPracticeWithHost(entry: PracticeActivity, logged: PracticeActivity[]) {
  try {
    if (!window.bocalHost?.rhythmPracticeEnded) return;
    const fresh = uncoveredSpans(spansOf(entry), mergeSpans(logged.flatMap(spansOf)));
    if (!fresh.length) return;
    const span = practiceSpanForHost({
      capturedAt: new Date(fresh[fresh.length - 1][1]).toISOString(),
      seconds: fresh.reduce((sum, [start, end]) => sum + end - start, 0) / 1000,
    });
    if (span) window.bocalHost?.rhythmPracticeEnded?.(span.startMs, span.endMs);
  } catch {
    // The rhythm feed is optional; logging the practice still completes.
  }
}

/** Logs a finished activity. With `stretches`, the seconds are theirs; without, one run of `seconds` up to `capturedAt`. False when it could not be saved. */
export function recordPracticeActivity(activity: Omit<PracticeActivity, "id" | "capturedAt"> & Partial<Pick<PracticeActivity, "id" | "capturedAt">>): boolean {
  if (typeof window === "undefined") return false;
  const capturedAt = activity.capturedAt ?? new Date().toISOString();
  const stretches = activity.stretches?.filter(isStretch);
  const entry: PracticeActivity = {
    id: activity.id ?? `activity-${capturedAt}-${Math.random().toString(36).slice(2, 8)}`,
    capturedAt,
    seconds: Math.max(0, Math.round(stretches ? stretches.reduce((sum, [start, end]) => sum + end - start, 0) : activity.seconds)),
    type: activity.type,
    stretches: stretches?.length ? stretches : undefined,
    instrumentId: activity.instrumentId,
    notes: activity.notes?.filter((note) => note.trim()).slice(0, 24),
    label: activity.label?.trim() || undefined,
  };
  let current: PracticeActivity[] = [];
  try {
    current = parsePracticeActivities(localStorage.getItem(PRACTICE_ACTIVITY_STORAGE_KEY));
  } catch {
    // Storage is unavailable; the write below reports it.
  }
  shareEndedPracticeWithHost(entry, current);
  try {
    storePracticeLog([entry, ...current]);
  } catch {
    reportRuntimeStatus("This practice session could not be saved. Check free space on this device.");
    return false;
  }
  window.dispatchEvent(new Event("bocal-practice-activity"));
  return true;
}

/** Moves runs of the header timer that older versions kept in their own list into the practice log. Runs once: the old list is removed when the log has them. */
export function importTimerSessions() {
  if (typeof window === "undefined") return;
  try {
    const sessions = parseSessions(localStorage.getItem(SESSIONS_STORAGE_KEY));
    if (sessions.length) {
      const current = parsePracticeActivities(localStorage.getItem(PRACTICE_ACTIVITY_STORAGE_KEY));
      const known = new Set(current.map((activity) => activity.id));
      const imported = sessions
        .filter((session) => session.seconds > 0 && Number.isFinite(Date.parse(session.date)))
        .map((session): PracticeActivity => ({
          id: `timer-${session.date}`,
          capturedAt: session.date,
          seconds: Math.round(session.seconds),
          type: "session",
          label: session.note?.trim() || PRACTICE_TIMER_LABEL,
        }))
        .filter((activity) => !known.has(activity.id));
      storePracticeLog(sortedByTime([...imported, ...current]));
    }
    localStorage.removeItem(SESSIONS_STORAGE_KEY);
    if (sessions.length) window.dispatchEvent(new Event("bocal-practice-activity"));
  } catch {
    // The old list stays where it is and is tried again next time.
  }
}

/** Newest first; entries without a readable time go last. */
export function sortedByTime(activities: PracticeActivity[]): PracticeActivity[] {
  const time = (activity: PracticeActivity) => Date.parse(activity.capturedAt) || 0;
  return [...activities].sort((left, right) => time(right) - time(left));
}

/** Forgets the daily totals of entries that left the detailed log. */
export function deletePracticeHistory() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(PRACTICE_HISTORY_STORAGE_KEY);
    window.dispatchEvent(new Event("bocal-practice-activity"));
  } catch {
    // Optional local delete; the stored totals are unchanged if this fails.
  }
}

/** Edits a logged activity's own label -- the one field a player would
 * plausibly want to correct after the fact (a mislabelled tool run) --
 * without touching its type, timestamp or duration, which are a record of
 * what actually happened. Silently a no-op for an unknown id. */
export function updatePracticeActivity(id: string, patch: { label?: string }) {
  if (typeof window === "undefined") return;
  try {
    const current = parsePracticeActivities(localStorage.getItem(PRACTICE_ACTIVITY_STORAGE_KEY));
    const next = current.map((activity) => (activity.id === id
      ? { ...activity, label: patch.label !== undefined ? (patch.label.trim().slice(0, 80) || undefined) : activity.label }
      : activity));
    localStorage.setItem(PRACTICE_ACTIVITY_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("bocal-practice-activity"));
  } catch {
    // Optional local edit; the stored record is unchanged if this fails.
  }
}

export function deletePracticeActivity(id: string) {
  if (typeof window === "undefined") return;
  try {
    const current = parsePracticeActivities(localStorage.getItem(PRACTICE_ACTIVITY_STORAGE_KEY));
    localStorage.setItem(PRACTICE_ACTIVITY_STORAGE_KEY, JSON.stringify(current.filter((activity) => activity.id !== id)));
    window.dispatchEvent(new Event("bocal-practice-activity"));
  } catch {
    // Optional local delete; the stored record is unchanged if this fails.
  }
}

function isSongWish(value: unknown): value is SongWish {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SongWish>;
  return typeof candidate.id === "string"
    && typeof candidate.title === "string"
    && typeof candidate.addedAt === "string"
    && (candidate.status === "wishlist" || candidate.status === "studying");
}

export function parseSongWishlist(raw: string | null | undefined): SongWish[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isSongWish).slice(0, 60) : [];
  } catch {
    return [];
  }
}

export function addSongWish(title: string) {
  if (typeof window === "undefined") return;
  const cleanTitle = title.trim().replace(/\s+/g, " ").slice(0, 100);
  if (!cleanTitle) return;
  const addedAt = new Date().toISOString();
  const entry: SongWish = {
    id: `wish-${addedAt}-${Math.random().toString(36).slice(2, 8)}`,
    title: cleanTitle,
    addedAt,
    status: "wishlist",
    progress: 0,
  };
  try {
    const current = parseSongWishlist(localStorage.getItem(SONG_WISHLIST_STORAGE_KEY));
    localStorage.setItem(SONG_WISHLIST_STORAGE_KEY, JSON.stringify([entry, ...current].slice(0, 60)));
    window.dispatchEvent(new Event("bocal-song-wishlist"));
  } catch {
    // A song title is a local convenience, not a condition of practice.
  }
}

export function updateSongWish(id: string, patch: Partial<Pick<SongWish, "status" | "instrumentId" | "progress">>) {
  if (typeof window === "undefined") return;
  try {
    const current = parseSongWishlist(localStorage.getItem(SONG_WISHLIST_STORAGE_KEY));
    const next = current.map((wish) => wish.id === id ? {
      ...wish,
      ...patch,
      progress: patch.progress === undefined ? wish.progress : Math.max(0, Math.min(100, Math.round(patch.progress))),
      updatedAt: new Date().toISOString(),
    } : wish);
    localStorage.setItem(SONG_WISHLIST_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event("bocal-song-wishlist"));
  } catch {
    // A progress update is optional; the rest of practice remains available.
  }
}
