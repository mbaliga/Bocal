export const PRACTICE_ACTIVITY_STORAGE_KEY = "bocal-practice-activity-v1";
export const SONG_WISHLIST_STORAGE_KEY = "bocal-song-wishlist-v1";
export const COMPLETED_PRACTICE_STORAGE_KEY = "bocal-completed-practice-v1";

export type PracticeActivityType = "tuning" | "fingering" | "rhythm" | "chords" | "analysis" | "repertoire" | "session" | "vocal";

export type PracticeActivity = {
  id: string;
  capturedAt: string;
  seconds: number;
  type: PracticeActivityType;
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

/** One run of the header's session timer (`bocal-sessions`, newest first, at most 30). */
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
 * Nothing else about the activity leaves the page. A no-op in a browser. */
function shareEndedPracticeWithHost(entry: PracticeActivity) {
  try {
    const span = practiceSpanForHost(entry);
    if (span) window.bocalHost?.rhythmPracticeEnded?.(span.startMs, span.endMs);
  } catch {
    // The rhythm feed is optional; logging the practice still completes.
  }
}

export function recordPracticeActivity(activity: Omit<PracticeActivity, "id" | "capturedAt"> & Partial<Pick<PracticeActivity, "id" | "capturedAt">>) {
  if (typeof window === "undefined") return;
  const capturedAt = activity.capturedAt ?? new Date().toISOString();
  const entry: PracticeActivity = {
    id: activity.id ?? `activity-${capturedAt}-${Math.random().toString(36).slice(2, 8)}`,
    capturedAt,
    seconds: Math.max(0, Math.round(activity.seconds)),
    type: activity.type,
    instrumentId: activity.instrumentId,
    notes: activity.notes?.filter((note) => note.trim()).slice(0, 24),
    label: activity.label?.trim() || undefined,
  };
  shareEndedPracticeWithHost(entry);
  try {
    const current = parsePracticeActivities(localStorage.getItem(PRACTICE_ACTIVITY_STORAGE_KEY));
    localStorage.setItem(PRACTICE_ACTIVITY_STORAGE_KEY, JSON.stringify([entry, ...current].slice(0, 360)));
    window.dispatchEvent(new Event("bocal-practice-activity"));
  } catch {
    // Local history is optional; the current practice interaction still completes.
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
