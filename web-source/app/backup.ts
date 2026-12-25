// One file with everything Bocal keeps on this device, and the way back.
//
// The file holds every `bocal-` value in localStorage as stored, plus the
// recordings from IndexedDB. Each screen already checks its own values when it
// reads them, so a value from an older version, or an edited file, is handled
// the same way as one already on the device.
//
// Restoring adds rather than wipes: lists whose items have ids (sessions,
// songs, exercises, melodies, presets, equipment) are joined, recordings that
// are not on the device yet are added, and single values such as the lesson
// note and settings take the file's version.
import {
  parsePracticeActivities,
  parsePracticeHistory,
  PRACTICE_ACTIVITY_STORAGE_KEY,
  practiceDayKey,
  sortedByTime,
  trimPracticeLog,
  importTimerSessions,
  type PracticeActivity,
  type PracticeHistory,
} from "./practice-data";
import { PRACTICE_HISTORY_STORAGE_KEY, PRACTICE_TIMER_STORAGE_KEY } from "./storage-keys";
import { sanitizeTags, sanitizeTakeKind, sanitizeTakeNotes } from "./take-policy";
import { MAX_NATIVE_EXPORT_BYTES, putStoredTake, readTakesForBackup, type StoredTake } from "./takes-store";

const BACKUP_KIND = "bocal-backup";
const BACKUP_VERSION = 1;
const KEY_PATTERN = /^bocal-[a-z0-9-]{1,60}$/;
/** Room kept free beside the recordings for names, tags and JSON punctuation. */
const TAKE_OVERHEAD_BYTES = 8 * 1024;

type BackupTake = Omit<StoredTake, "blob"> & { data: string };
export type Backup = { values: Record<string, string>; takes: BackupTake[] };

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

/** A file's text. Through Response, because Blob.text() is newer than the oldest Android WebView Bocal runs on. */
export function readFileText(file: Blob): Promise<string> {
  return new Response(file).text();
}

function base64ToBytes(data: string): Uint8Array<ArrayBuffer> {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/** Every stored Bocal value except a running timer, which belongs to this moment on this device. */
function storedValues(): Record<string, string> {
  const values: Record<string, string> = {};
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key || !KEY_PATTERN.test(key) || key === PRACTICE_TIMER_STORAGE_KEY) continue;
    const value = localStorage.getItem(key);
    if (value !== null) values[key] = value;
  }
  return values;
}

/** The backup text, with the newest recordings first and no larger than `maxBytes`. */
export async function buildBackup(values: Record<string, string>, takes: StoredTake[], maxBytes = Number.POSITIVE_INFINITY): Promise<{ text: string; takesLeftOut: number }> {
  const head = { kind: BACKUP_KIND, schemaVersion: BACKUP_VERSION, exportedAt: new Date().toISOString(), values };
  let size = new Blob([JSON.stringify(head)]).size + TAKE_OVERHEAD_BYTES;
  const packed: BackupTake[] = [];
  for (const { blob, ...details } of takes) {
    const takeSize = Math.ceil(blob.size / 3) * 4 + TAKE_OVERHEAD_BYTES;
    if (size + takeSize > maxBytes) continue;
    size += takeSize;
    packed.push({ ...details, data: bytesToBase64(new Uint8Array(await new Response(blob).arrayBuffer())) });
  }
  return { text: JSON.stringify({ ...head, takes: packed }), takesLeftOut: takes.length - packed.length };
}

export async function createBackup(): Promise<{ file: File; takes: number; takesLeftOut: number | "unreadable" }> {
  importTimerSessions();
  let takes: StoredTake[] = [];
  let readable = true;
  try {
    takes = await readTakesForBackup();
  } catch {
    readable = false;
  }
  // The Android save screen takes files up to a fixed size; a browser download has no such limit.
  const { text, takesLeftOut } = await buildBackup(storedValues(), takes, window.bocalHost ? MAX_NATIVE_EXPORT_BYTES : undefined);
  const file = new File([text], `bocal-backup-${practiceDayKey(new Date())}.json`, { type: "application/json" });
  return { file, takes: takes.length - takesLeftOut, takesLeftOut: readable ? takesLeftOut : "unreadable" };
}

function isBackupTake(value: unknown): value is BackupTake {
  if (!value || typeof value !== "object") return false;
  const take = value as Partial<BackupTake>;
  return typeof take.id === "string" && take.id.length > 0 && typeof take.name === "string" && typeof take.mime === "string"
    && typeof take.createdAt === "string" && Number.isFinite(Date.parse(take.createdAt))
    && typeof take.seconds === "number" && Number.isFinite(take.seconds) && take.seconds >= 0
    && typeof take.data === "string";
}

/** The backup in a file's text, or null when it is not one this version can read. */
export function parseBackup(text: string): Backup | null {
  try {
    const parsed = JSON.parse(text) as { kind?: unknown; schemaVersion?: unknown; values?: unknown; takes?: unknown } | null;
    if (!parsed || parsed.kind !== BACKUP_KIND || parsed.schemaVersion !== BACKUP_VERSION) return null;
    if (!parsed.values || typeof parsed.values !== "object" || Array.isArray(parsed.values)) return null;
    const values: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed.values)) {
      if (KEY_PATTERN.test(key) && key !== PRACTICE_TIMER_STORAGE_KEY && typeof value === "string") values[key] = value;
    }
    return { values, takes: Array.isArray(parsed.takes) ? parsed.takes.filter(isBackupTake) : [] };
  } catch {
    return null;
  }
}

type WithId = { id: string };
function isListWithIds(value: unknown): value is WithId[] {
  return Array.isArray(value) && value.every((item) => Boolean(item) && typeof item === "object" && typeof (item as Partial<WithId>).id === "string");
}
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function joinLists(mine: WithId[], theirs: WithId[]): WithId[] {
  const known = new Set(mine.map((item) => item.id));
  return [...mine, ...theirs.filter((item) => !known.has(item.id))];
}

/** One stored value after a restore: lists with ids are joined, objects are joined field by field, anything else is the file's. */
export function mergeStoredValue(mine: string | null, theirs: string): string {
  if (mine === null) return theirs;
  try {
    const left: unknown = JSON.parse(mine);
    const right: unknown = JSON.parse(theirs);
    if (isListWithIds(left) && isListWithIds(right)) return JSON.stringify(joinLists(left, right));
    if (isPlainObject(left) && isPlainObject(right)) {
      const joined: Record<string, unknown> = { ...left };
      for (const [key, value] of Object.entries(right)) {
        const own = left[key];
        joined[key] = isListWithIds(own) && isListWithIds(value) ? joinLists(own, value) : value;
      }
      return JSON.stringify(joined);
    }
  } catch {
    // Plain text, such as the lesson note.
  }
  return theirs;
}

/** The practice log and daily totals of both sides, with no session counted twice. */
export function mergePracticeLogs(
  mine: { activities: PracticeActivity[]; history: PracticeHistory },
  theirs: { activities: PracticeActivity[]; history: PracticeHistory },
): { activities: PracticeActivity[]; history: PracticeHistory } {
  const known = new Set(mine.activities.map((activity) => activity.id));
  // A session from a day this device already keeps as a total is in that total.
  const added = theirs.activities.filter((activity) => {
    const captured = new Date(activity.capturedAt);
    return !known.has(activity.id) && !(Number.isFinite(captured.getTime()) && mine.history[practiceDayKey(captured)]);
  });
  const history = { ...mine.history };
  for (const [key, day] of Object.entries(theirs.history)) {
    if (!history[key] || day.seconds > history[key].seconds) history[key] = day;
  }
  return trimPracticeLog(sortedByTime([...mine.activities, ...added]), history);
}

/** Puts a backup back. All values change together, or none do when space runs out. */
export async function restoreBackup(backup: Backup): Promise<{ saved: boolean; takesFailed: number }> {
  importTimerSessions();
  const next = new Map<string, string>();
  for (const [key, value] of Object.entries(backup.values)) next.set(key, mergeStoredValue(localStorage.getItem(key), value));
  const log = mergePracticeLogs(
    {
      activities: parsePracticeActivities(localStorage.getItem(PRACTICE_ACTIVITY_STORAGE_KEY)),
      history: parsePracticeHistory(localStorage.getItem(PRACTICE_HISTORY_STORAGE_KEY)),
    },
    {
      activities: parsePracticeActivities(backup.values[PRACTICE_ACTIVITY_STORAGE_KEY]),
      history: parsePracticeHistory(backup.values[PRACTICE_HISTORY_STORAGE_KEY]),
    },
  );
  next.set(PRACTICE_ACTIVITY_STORAGE_KEY, JSON.stringify(log.activities));
  if (Object.keys(log.history).length) next.set(PRACTICE_HISTORY_STORAGE_KEY, JSON.stringify(log.history));
  else next.delete(PRACTICE_HISTORY_STORAGE_KEY);

  const before = new Map([...next.keys()].map((key) => [key, localStorage.getItem(key)] as const));
  try {
    for (const [key, value] of next) localStorage.setItem(key, value);
  } catch {
    for (const key of before.keys()) localStorage.removeItem(key);
    for (const [key, value] of before) if (value !== null) localStorage.setItem(key, value);
    return { saved: false, takesFailed: 0 };
  }

  let takesFailed = 0;
  if (backup.takes.length) {
    let known = new Set<string>();
    try {
      known = new Set((await readTakesForBackup()).map((take) => take.id));
    } catch {
      return { saved: true, takesFailed: backup.takes.length };
    }
    for (const { data, ...take } of backup.takes) {
      if (known.has(take.id)) continue;
      const stored = await restoreTake(take, data);
      if (!stored) takesFailed += 1;
    }
  }
  return { saved: true, takesFailed };
}

async function restoreTake(take: Omit<BackupTake, "data">, data: string): Promise<boolean> {
  try {
    return await putStoredTake(unpackTake({ ...take, data }));
  } catch {
    return false;
  }
}

export function unpackTake({ data, ...take }: BackupTake): StoredTake {
  const mime = /^(audio|video)\/[\w.+-]+(;.*)?$/.test(take.mime) ? take.mime : "audio/webm";
  const kind = sanitizeTakeKind(take.kind);
  return {
    id: take.id,
    name: take.name.slice(0, 60),
    createdAt: take.createdAt,
    seconds: take.seconds,
    mime,
    blob: new Blob([base64ToBytes(data)], { type: mime }),
    tags: sanitizeTags(take.tags),
    notes: sanitizeTakeNotes(take.notes),
    ...(kind ? { kind } : {}),
  };
}
