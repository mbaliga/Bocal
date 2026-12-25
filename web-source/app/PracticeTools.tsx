"use client";

import {
  Award,
  Activity,
  Archive,
  ArchiveRestore,
  BookOpen,
  Check,
  CircleDot,
  ClipboardCheck,
  Clock3,
  Gauge,
  Headphones,
  ListChecks,
  Music2,
  Pencil,
  Play,
  Plus,
  Save,
  Share2,
  Sparkles,
  Target,
  Trash2,
  UserRound,
  Waves,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from "react";
import { createBackup, parseBackup, readFileText, restoreBackup } from "./backup";
import {
  addSongWish,
  COMPLETED_PRACTICE_STORAGE_KEY,
  deletePracticeActivity,
  deletePracticeHistory,
  parsePracticeActivities,
  parsePracticeHistory,
  parseSongWishlist,
  PRACTICE_ACTIVITY_STORAGE_KEY,
  practiceDayKey,
  practiceSecondsByDay,
  SONG_WISHLIST_STORAGE_KEY,
  updatePracticeActivity,
  updateSongWish,
  type PracticeActivity,
  type PracticeActivityType,
  type PracticeHistory,
  type SongWish,
} from "./practice-data";
import { saveOrShareFile } from "./takes-store";
import {
  calculateSkillRating,
  emptySkillEvidence,
  parseSkillEvidence,
  SKILL_EVIDENCE_STORAGE_KEY,
  type SkillEvidenceBundle,
} from "./skill-rating";
// Imported (not redeclared) from storage-keys.ts, per the wave-2 plan's
// "PulseView.tsx/PracticeTools.tsx (import only)" note.
import { LESSON_NOTE_STORAGE_KEY, PRACTICE_HISTORY_STORAGE_KEY, WEEKLY_GOAL_STORAGE_KEY } from "./storage-keys";
import { WEEKLY_GOAL_EVENT } from "./widget-snapshot";
import "./styles/practice.css";

// PulseView used to live in this file; it moved to its own module (see
// PulseView.tsx for why) but stays re-exported here so page.tsx's existing
// `import { PulseView } from "./PracticeTools"` needs no change in this
// wave. WP1/page.tsx: the new home is `./PulseView` if you want to import it
// directly (and it now takes an optional `tuningOptions` prop).
export { PulseView } from "./PulseView";

const ACTIVITY_LABELS: Record<PracticeActivityType, string> = {
  tuning: "Tune",
  fingering: "Fingering",
  rhythm: "Pulse",
  chords: "Chords",
  analysis: "Analysis",
  repertoire: "Repertoire",
  session: "General",
  vocal: "Vocal",
};

const ACTIVITY_COLORS: Record<PracticeActivityType, string> = {
  tuning: "#08fed5",
  fingering: "#a28fff",
  rhythm: "#ffbf62",
  chords: "#ff7d91",
  analysis: "#82a8ff",
  repertoire: "#8fd48d",
  session: "#8f8f93",
  vocal: "#c4a7ff",
};

/** `bocal-completed-practice-v1`: same shape guard as parseSessions, so a bad value can't crash `completed.includes(...)` in render. */
function parseCompleted(raw: string | null): string[] {
  try {
    const parsed = JSON.parse(raw ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** Today and the six days before it, oldest first, with the seconds practised on each. */
function lastSevenDays(secondsByDay: Map<string, number>) {
  const now = new Date();
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - index), 12);
    const key = practiceDayKey(date);
    const seconds = secondsByDay.get(key) ?? 0;
    return { key, day: date.toLocaleDateString(undefined, { weekday: "narrow" }), seconds, minutes: Math.round(seconds / 60) };
  });
}

/** Day bucket for a logged activity, matching the keys lastSevenDays emits. */
function activityDayKey(activity: PracticeActivity) {
  const captured = new Date(activity.capturedAt);
  return Number.isFinite(captured.getTime()) ? practiceDayKey(captured) : "";
}

/** "12 min", "1h 05m", or an em dash for nothing yet -- sized for the day orbit chips. */
function minuteLabel(seconds: number) {
  if (!(seconds > 0)) return "\u2014";
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "<1 min";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}

export function PracticeView({
  onOpenTuner,
  onOpenSax,
  onOpenPulse,
  instrumentId,
}: {
  onOpenTuner: () => void;
  onOpenSax: () => void;
  onOpenPulse: () => void;
  /** The chosen instrument; the guitar-only chord pattern is listed only for guitar. */
  instrumentId?: string;
}) {
  const [completed, setCompleted] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  const [activities, setActivities] = useState<PracticeActivity[]>([]);
  const [history, setHistory] = useState<PracticeHistory>({});
  const [songWishes, setSongWishes] = useState<SongWish[]>([]);
  const [songTitle, setSongTitle] = useState("");
  const [weeklyGoal, setWeeklyGoal] = useState(60);
  const [skillEvidence, setSkillEvidence] = useState<SkillEvidenceBundle>(() => emptySkillEvidence());

  useEffect(() => {
    // Each key is restored in its own try: local storage can be unavailable
    // (private browsing) or one key can hold hand-edited/corrupt JSON, and
    // neither case should blank out the other five restores along with it.
    const restore = () => {
      try { setActivities(parsePracticeActivities(localStorage.getItem(PRACTICE_ACTIVITY_STORAGE_KEY))); } catch { /* ignore */ }
      try { setHistory(parsePracticeHistory(localStorage.getItem(PRACTICE_HISTORY_STORAGE_KEY))); } catch { /* ignore */ }
      try { setSongWishes(parseSongWishlist(localStorage.getItem(SONG_WISHLIST_STORAGE_KEY))); } catch { /* ignore */ }
      try { setCompleted(parseCompleted(localStorage.getItem(COMPLETED_PRACTICE_STORAGE_KEY))); } catch { /* ignore */ }
      try { setWeeklyGoal(Number(localStorage.getItem(WEEKLY_GOAL_STORAGE_KEY) ?? 60)); } catch { /* ignore */ }
      try { setSavedNote(localStorage.getItem(LESSON_NOTE_STORAGE_KEY) ?? ""); } catch { /* ignore */ }
      try { setSkillEvidence(parseSkillEvidence(localStorage.getItem(SKILL_EVIDENCE_STORAGE_KEY))); } catch { /* ignore */ }
    };
    const restoreTimer = window.setTimeout(restore, 0);
    window.addEventListener("bocal-skill-evidence", restore);
    window.addEventListener("bocal-practice-activity", restore);
    window.addEventListener("bocal-song-wishlist", restore);
    window.addEventListener("storage", restore);
    return () => {
      window.clearTimeout(restoreTimer);
      window.removeEventListener("bocal-skill-evidence", restore);
      window.removeEventListener("bocal-practice-activity", restore);
      window.removeEventListener("bocal-song-wishlist", restore);
      window.removeEventListener("storage", restore);
    };
  }, []);

  // One record behind every number on this screen: the log (which the header
  // timer joins) plus the daily totals of its oldest entries, with time that
  // several tools shared counted once.
  const secondsByDay = useMemo(() => practiceSecondsByDay(activities, history), [activities, history]);
  const week = useMemo(() => lastSevenDays(secondsByDay), [secondsByDay]);
  const totalMinutes = useMemo(() => Math.round(week.reduce((sum, day) => sum + day.seconds, 0) / 60), [week]);
  const activeDays = useMemo(() => week.filter((day) => day.seconds > 0).length, [week]);
  const skillRating = useMemo(() => calculateSkillRating(skillEvidence), [skillEvidence]);
  // Matches the neighbouring Days/streak cards, which are also windowed to
  // the last 7 days: mixing an all-time total in here under a "this week"
  // label made the two cards on this screen silently disagree about what
  // "this week" meant.
  const weekDayKeys = useMemo(() => new Set(week.map((day) => day.key)), [week]);
  const activitiesByType = useMemo(() => (Object.keys(ACTIVITY_LABELS) as PracticeActivityType[])
    .map((type) => ({
      type,
      seconds: [...practiceSecondsByDay(activities, history, type)].reduce((sum, [key, seconds]) => (weekDayKeys.has(key) ? sum + seconds : sum), 0),
    }))
    .filter((item) => item.seconds > 0), [activities, history, weekDayKeys]);
  const notes = useMemo(() => Object.entries(activities.flatMap((activity) => activity.notes ?? []).reduce<Record<string, number>>((counts, noteName) => {
    counts[noteName] = (counts[noteName] ?? 0) + 1;
    return counts;
  }, {})).sort((left, right) => right[1] - left[1]).slice(0, 6), [activities]);
  const goalProgress = Math.min(100, Math.round((totalMinutes / Math.max(1, weeklyGoal)) * 100));
  // Counted over every stored activity (not just the 7-day window shown
  // elsewhere on this screen), and starting at yesterday rather than today:
  // a player who practised the six days before today, but hasn't yet opened
  // Bocal today, should see their real streak rather than "0 day streak"
  // until they do.
  const currentStreak = useMemo(() => {
    const daysWithActivity = new Set([...secondsByDay.keys(), ...activities.map(activityDayKey).filter(Boolean)]);
    const today = new Date();
    const todayKey = practiceDayKey(today);
    let streak = 0;
    let cursor = daysWithActivity.has(todayKey) ? 0 : 1;
    for (;;) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - cursor, 12);
      if (!daysWithActivity.has(practiceDayKey(date))) break;
      streak += 1;
      cursor += 1;
    }
    return streak;
  }, [activities, secondsByDay]);
  const saveNote = () => {
    const clean = note.trim();
    if (!clean) return;
    setSavedNote(clean);
    setNote("");
    try { localStorage.setItem(LESSON_NOTE_STORAGE_KEY, clean); } catch { /* Non-critical local enhancement. */ }
  };
  const exportData = () => {
    const sessions = activities.filter((activity) => activity.type === "session").map((activity) => ({ date: activity.capturedAt, seconds: activity.seconds }));
    const payload = { schemaVersion: 2, exportedAt: new Date().toISOString(), sessions, activities, olderDays: history, songWishes, lessonNote: savedNote, completed, skillEvidence, skillRating };
    const json = JSON.stringify(payload, null, 2);
    const file = new File([json], "bocal-practice-data.json", { type: "application/json" });
    // A short human-readable line rides along with the file. What the player
    // usually wants is to send this to a teacher, and a teacher opening a
    // message that is only a JSON attachment learns nothing from the preview.
    const summary =
      `Bocal practice export · ${totalMinutes} focused minutes over ${activeDays} ` +
      `${activeDays === 1 ? "day" : "days"} in the last week · ` +
      `${skillRating.evidence.acceptedPitchFrames} accepted pitch frames.`;

    // Android has its own system Save As picker with bounded transfer and
    // cancellation/failure feedback (see takes-store.ts's saveOrShareFile,
    // the same save path takes/analysis exports already use); the plain
    // blob-anchor download below is a silent no-op there, so route through
    // it whenever the native bridge is present rather than falling through
    // to that download.
    if (typeof window !== "undefined" && window.bocalHost) {
      // The system picker reports the result itself; "Saved." here would be a guess.
      void saveOrShareFile(file).then((started) => setShareMessage(started ? "Choose where to save it." : ""));
      return;
    }

    // In the browser, prefer the OS sharesheet. On a phone "export" nearly
    // always means "send this to someone", and a download drops the file
    // into a folder the player then has to go and find. canShare is
    // synchronous, so the click gesture that permits share() is still live
    // when we call it.
    if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
      navigator
        .share({ files: [file], title: "Bocal practice data", text: summary })
        .then(() => setShareMessage("Shared."))
        .catch((error: unknown) => {
          // Dismissing the sheet is a decision, not a failure. Anything else
          // falls back to the same save path so the data is never trapped in the app.
          if (error instanceof DOMException && error.name === "AbortError") return;
          void saveOrShareFile(file).then((started) => setShareMessage(started ? "Saved to your downloads." : ""));
        });
      return;
    }
    void saveOrShareFile(file).then((started) => setShareMessage(started ? "Saved to your downloads." : ""));
  };
  const addWish = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!songTitle.trim()) return;
    addSongWish(songTitle);
    setSongTitle("");
  };
  const chordFlowProgress = Math.min(100, activities.reduce((chords, activity) => (activity.type === "chords" ? chords + Math.max(1, activity.notes?.length ?? 0) : chords), 0) * 25);
  const toggleComplete = (id: string) => setCompleted((current) => {
    const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
    try { localStorage.setItem(COMPLETED_PRACTICE_STORAGE_KEY, JSON.stringify(next)); } catch { /* Optional local checklist persistence. */ }
    return next;
  });
  const changeWeeklyGoal = (next: number) => {
    setWeeklyGoal(next);
    try { localStorage.setItem(WEEKLY_GOAL_STORAGE_KEY, String(next)); } catch { /* Optional local goal persistence. */ }
    // The Android home-screen widgets show minutes against this goal.
    window.dispatchEvent(new Event(WEEKLY_GOAL_EVENT));
  };

  return (
    <div className="content-wrap practice-view">
      <section className="section-heading practice-heading">
        <div><p className="eyebrow">Practice · Your studio</p><h1>Plan your next session.</h1><p>Pick a short set, keep the notes that matter, and see what you actually practised.</p></div>
        <div className="export-stack">
          <button className="button secondary export-button" onClick={exportData}>
            <Share2 size={15} /> Share my progress
          </button>
          {shareMessage && <small className="export-status" role="status">{shareMessage}</small>}
        </div>
      </section>

      <SkillRatingCard
        rating={skillRating}
        onOpenTuner={onOpenTuner}
        onOpenSax={onOpenSax}
        onOpenPulse={onOpenPulse}
      />

      <div className="practice-overview">
        <section className="focus-plan" id="ctx-practice-today">
          <div className="practice-card-head"><div><span className="card-kicker"><Sparkles size={14} /> Today · 15 minutes</span><h2>Your next focused set</h2></div><span className="plan-progress">{completed.length}/3</span></div>
          <PracticeItem id="tone" title="Long-tone center" detail="A4 · 60 seconds × 3" time="4 min" active done={completed.includes("tone")} onToggle={toggleComplete} />
          <PracticeItem id="scale" title="G major, full range" detail="Tongued → slurred · 72 BPM" time="5 min" done={completed.includes("scale")} onToggle={toggleComplete} />
          <PracticeItem id="piece" title="Phrase craft" detail="Your own chart · a clean, small section" time="6 min" done={completed.includes("piece")} onToggle={toggleComplete} />
        </section>

        <section className="week-card">
          <div className="practice-card-head"><div><span className="card-kicker"><Activity size={14} /> Last seven days</span><h2>{totalMinutes} focused minutes</h2></div><span className="trend-chip">Device data</span></div>
          <div className="week-chart">{week.map((item) => <div key={item.key}><i style={{ height: `${Math.max(4, item.minutes / Math.max(24, ...week.map((day) => day.minutes)) * 100)}%` }} className={item.minutes === 0 ? "is-empty" : ""} /><span>{item.day}</span></div>)}</div>
          <div className="week-summary"><span><strong>{activeDays}</strong> days played</span><span><strong>{skillRating.evidence.acceptedPitchFrames}</strong> accepted pitch frames</span></div>
        </section>
      </div>

      <section className="practice-goal-card" aria-labelledby="practice-goal-title">
        <div className="practice-goal-copy"><span className="card-kicker"><Target size={14} /> Gentle goal</span><h2 id="practice-goal-title">A little structure, no guilt.</h2><p>{totalMinutes ? `${totalMinutes} focused minutes are logged this week.` : "Set a small weekly target and let the record build naturally."}</p></div>
        <div className="goal-ring" style={{ "--goal-progress": `${goalProgress}%` } as CSSProperties}><strong>{goalProgress}%</strong><small>of {weeklyGoal} min</small></div>
        <div className="goal-stats"><span><Award size={15} /><strong>{currentStreak}</strong><small>day streak</small></span><span><Activity size={15} /><strong>{activeDays}</strong><small>active days</small></span></div>
        <label className="goal-picker"><span>Weekly target</span><select value={weeklyGoal} onChange={(event) => changeWeeklyGoal(Number(event.target.value))}>{[30, 60, 90, 120, 180].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label>
      </section>

      <section className="practice-visualizer" aria-labelledby="practice-map-title">
        <header className="practice-visualizer-head"><div><span className="card-kicker"><Activity size={14} /> Practice map</span><h2 id="practice-map-title">See the shape of your work.</h2><p>Every completed Bocal tool records locally. The circles show days, the bars show practice type, and the notes show what the tuner or chord player heard.</p></div><span className="local-chip"><Archive size={12} /> Device data</span></header>
        <div className="practice-map-grid">
          <article className="day-orbit-card"><span>Days</span><div className="day-orbit">{week.map((day) => <div key={day.key} className={day.seconds ? "is-active" : ""} style={{ "--day-size": `${Math.max(30, Math.min(100, 28 + Math.sqrt(day.seconds) * 5))}%` } as CSSProperties}><i /><strong>{day.day}</strong><small>{minuteLabel(day.seconds)}</small></div>)}</div><p>{activeDays ? `${activeDays} active ${activeDays === 1 ? "day" : "days"} recorded this week.` : "Your first completed tool will light up this week."}</p></article>
          <article className="type-distribution-card"><span>Types · this week</span>{activitiesByType.length ? <div className="type-distribution">{activitiesByType.map((item) => <div key={item.type}><span>{ACTIVITY_LABELS[item.type]}</span><i><b style={{ width: `${Math.max(7, item.seconds / Math.max(...activitiesByType.map((entry) => entry.seconds)) * 100)}%`, background: ACTIVITY_COLORS[item.type] }} /></i><strong>{minuteLabel(item.seconds)}</strong></div>)}</div> : <EmptyInsight text="Finish a tuning, pulse or chord flow to build this picture." />}</article>
          <article className="note-distribution-card"><span>Notes</span>{notes.length ? <div className="note-cloud">{notes.map(([noteName, count], index) => <span key={noteName} style={{ "--note-weight": `${Math.max(0.78, 1.28 - index * 0.09)}` } as CSSProperties}><b>{noteName}</b><small>{count}x</small></span>)}</div> : <EmptyInsight text="Clear tuner frames and chord roots appear here after you play." />}</article>
          <article className="gentle-win-card"><Sparkles size={17} /><span>Small win</span><strong>{activeDays ? "You made room for music this week." : "Your next two minutes count."}</strong><p>{activeDays ? "Keep the next session tiny and specific. Consistency is more useful than a streak counter." : "Start a tuner, pulse or chord flow. Bocal will remember the work, not guilt you into it."}</p></article>
        </div>
      </section>

      <PracticeLog activities={activities} history={history} />

      <CoachBoard />

      <div className="practice-lower-grid">
        <section className="repertoire-card" id="ctx-practice-songs">
          <div className="list-card-head"><div><span className="card-kicker"><Music2 size={14} /> Repertoire</span><h2>In the shed</h2></div><span className="local-chip"><Archive size={12} /> Local</span></div>
          {instrumentId === "guitar" && <RepertoireRow title="Four-chord flow" meta="Original Bocal practice pattern · guitar" progress={chordFlowProgress} status="Playable" />}
          {songWishes.slice(0, 3).map((wish) => <RepertoireRow key={wish.id} title={wish.title} meta="Local title only · add your own licensed chart or audio" progress={wish.progress ?? 0} status={wish.status === "studying" ? "Studying" : "Wishlist"} onProgress={(progress) => updateSongWish(wish.id, { progress, status: progress > 0 ? "studying" : wish.status })} onStatus={() => updateSongWish(wish.id, { status: wish.status === "studying" ? "wishlist" : "studying" })} />)}
          {!songWishes.length && <RepertoireRow title="No songs saved yet" meta="Add a title you want to work on. Bocal does not include unlicensed scores, tabs or audio." progress={0} status="Wishlist" />}
          <form className="song-wishlist-form" onSubmit={addWish}>
            <input value={songTitle} onChange={(event) => setSongTitle(event.target.value)} placeholder="Add a song to your wishlist" aria-label="Song title to add to wishlist" maxLength={100} />
            <button type="submit" aria-label="Add song to wishlist" disabled={!songTitle.trim()}><Plus size={16} /></button>
          </form>
        </section>

        <section className="lesson-card">
          <div className="list-card-head"><div><span className="card-kicker"><BookOpen size={14} /> Lesson log</span><h2>Keep the useful bit</h2></div><span className="local-chip"><Archive size={12} /> Local</span></div>
          {savedNote && <blockquote>{savedNote}</blockquote>}
          <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="What should future-you remember?" aria-label="Lesson note" />
          <button className="save-note" onClick={saveNote} disabled={!note.trim()}><Save size={15} /> Save note</button>
        </section>

        <EquipmentLog />
      </div>

      <BackupCard hasData={activities.length > 0} />
    </div>
  );
}

/** Everything Bocal keeps on this device, in one file, and back again (backup.ts). */
function BackupCard({ hasData }: { hasData: boolean }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const save = async () => {
    setBusy(true);
    setMessage("");
    try {
      const { file, takes, takesLeftOut } = await createBackup();
      const started = await saveOrShareFile(file);
      const left = takesLeftOut === "unreadable"
        ? " Recordings could not be read and are not in this file."
        : takesLeftOut > 0
          ? ` ${takesLeftOut} of ${takes + takesLeftOut} recordings did not fit. Save ${takesLeftOut === 1 ? "it" : "them"} from Analyze or Vocal.`
          : "";
      setMessage(started ? `${window.bocalHost ? "Choose where to save it." : "Saved to your downloads."}${left}` : "");
    } catch {
      setMessage("The backup could not be made.");
    }
    setBusy(false);
  };

  const restore = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      const backup = parseBackup(await readFileText(file));
      if (!backup) setMessage("This is not a Bocal backup file.");
      else if (!hasData || window.confirm("Restore this backup? Its sessions, songs and recordings are added to yours. Notes and settings are replaced.")) {
        const result = await restoreBackup(backup);
        if (!result.saved) setMessage("Not enough space on this device. Nothing was changed.");
        else {
          setMessage(result.takesFailed ? `Restored, except ${result.takesFailed} ${result.takesFailed === 1 ? "recording" : "recordings"}. Free some space and restore again.` : "Restored.");
          // Every screen reads its settings when it opens, so start afresh.
          window.setTimeout(() => window.location.reload(), result.takesFailed ? 5000 : 1200);
        }
      }
    } catch {
      setMessage("This file could not be read.");
    }
    setBusy(false);
  };

  return (
    <section className="equipment-card backup-card" id="ctx-practice-backup" aria-labelledby="practice-backup-title">
      <div className="list-card-head"><div><span className="card-kicker"><Archive size={14} /> Backup</span><h2 id="practice-backup-title">Keep a copy</h2></div></div>
      <p>One file with your practice, songs, notes, settings and recordings.</p>
      <input ref={inputRef} className="visually-hidden" type="file" accept="application/json,.json" aria-label="Backup file to restore" tabIndex={-1} onChange={(event) => void restore(event)} />
      <div className="coach-actions">
        <button type="button" className="button secondary" disabled={busy} onClick={() => void save()}><Save size={14} /> Save backup</button>
        <button type="button" className="button secondary" disabled={busy} onClick={() => inputRef.current?.click()}><ArchiveRestore size={14} /> Restore backup</button>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}

type EquipmentKind = "reed" | "mouthpiece" | "other";
type EquipmentItem = { id: string; label: string; kind: EquipmentKind; addedAt: string };
const EQUIPMENT_LOG_KEY = "bocal-setup-log-v1";
const EQUIPMENT_KIND_LABELS: Record<EquipmentKind, string> = { reed: "Reed", mouthpiece: "Mouthpiece", other: "Other" };

function parseEquipmentLog(raw: string | null): EquipmentItem[] {
  try {
    const parsed = JSON.parse(raw ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is EquipmentItem =>
      Boolean(item) && typeof item === "object" && typeof item.id === "string" && typeof item.label === "string" && typeof item.addedAt === "string"
      && (item.kind === "reed" || item.kind === "mouthpiece" || item.kind === "other"));
  } catch {
    return [];
  }
}

function daysInRotation(addedAt: string) {
  const opened = new Date(addedAt).getTime();
  if (!Number.isFinite(opened)) return null;
  return Math.max(0, Math.floor((Date.now() - opened) / 86_400_000));
}

/**
 * A real local log of the player's own reeds/mouthpieces, replacing the
 * fixed "Vandoren Traditional" / "Yamaha 4C" placeholder that used to render
 * for every fresh profile as if it were the player's actual gear
 * (metronome.md "Equipment card ... presented as the player's own data").
 * Everything here is what the player typed in, kept only on this device.
 */
function EquipmentLog() {
  const [items, setItems] = useState<EquipmentItem[]>(() => (typeof window === "undefined" ? [] : parseEquipmentLog(localStorage.getItem(EQUIPMENT_LOG_KEY))));
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<EquipmentKind>("reed");

  const persist = (next: EquipmentItem[]) => {
    setItems(next);
    try { localStorage.setItem(EQUIPMENT_LOG_KEY, JSON.stringify(next)); } catch { /* Optional local equipment log. */ }
  };
  const addItem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clean = label.trim().slice(0, 60);
    if (!clean) return;
    const item: EquipmentItem = { id: `setup-${Date.now()}`, label: clean, kind, addedAt: new Date().toISOString() };
    persist([item, ...items].slice(0, 12));
    setLabel("");
  };
  const removeItem = (id: string) => persist(items.filter((item) => item.id !== id));

  return (
    <section className="equipment-card">
      <div className="list-card-head"><div><span className="card-kicker"><Gauge size={14} /> Equipment</span><h2>Your current setup</h2></div></div>
      {items.length ? (
        <ul className="setup-log-list">
          {items.map((item) => {
            const days = daysInRotation(item.addedAt);
            return (
              <li key={item.id} className="setup-row">
                <span className={`setup-art ${item.kind === "mouthpiece" ? "mouthpiece" : ""}`}>{EQUIPMENT_KIND_LABELS[item.kind][0]}</span>
                <div><strong>{item.label}</strong><span>{EQUIPMENT_KIND_LABELS[item.kind]}{days !== null ? ` · ${days} ${days === 1 ? "day" : "days"} in rotation` : ""}</span></div>
                <button type="button" aria-label={`Remove ${item.label}`} onClick={() => removeItem(item.id)}><X size={13} /></button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyInsight text="Log the reed or mouthpiece you're playing on so Bocal can track how long it's been in rotation." />
      )}
      <form className="setup-log-form" onSubmit={addItem}>
        <select value={kind} onChange={(event) => setKind(event.target.value as EquipmentKind)} aria-label="Equipment kind">
          {(Object.keys(EQUIPMENT_KIND_LABELS) as EquipmentKind[]).map((option) => <option key={option} value={option}>{EQUIPMENT_KIND_LABELS[option]}</option>)}
        </select>
        <input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="e.g. Vandoren Traditional 3" aria-label="Equipment name" maxLength={60} />
        <button type="submit" disabled={!label.trim()}><Plus size={14} /> Log it</button>
      </form>
    </section>
  );
}

const PRACTICE_LOG_PAGE_SIZE = 15;

/** "3:45 PM" style time for one logged entry, plus the day for anything
 * older than today -- a full ISO timestamp is precise but unreadable at a
 * glance, and a bare relative "2h ago" goes stale the moment the page sits
 * open. */
function activityTimeLabel(capturedAt: string) {
  const date = new Date(capturedAt);
  if (!Number.isFinite(date.getTime())) return "Unknown time";
  const now = new Date();
  const sameDay = practiceDayKey(date) === practiceDayKey(now);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return sameDay ? time : `${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}

/**
 * A per-session list of every logged practice activity (tuner, metronome,
 * tone generator, analysis, chords, repertoire), newest first, with a rename
 * and a delete per row -- the practice map above shows the shape of the
 * work; this is the actual record behind it. Shows the most recent
 * PRACTICE_LOG_PAGE_SIZE entries with a "show more" step rather than every
 * stored entry at once, since a long-running device can hold up to 360. One
 * last row stands for the entries older than that, kept as daily totals.
 */
function PracticeLog({ activities, history }: { activities: PracticeActivity[]; history: PracticeHistory }) {
  const [visibleCount, setVisibleCount] = useState(PRACTICE_LOG_PAGE_SIZE);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");

  const startEdit = (activity: PracticeActivity) => {
    setEditingId(activity.id);
    setEditingLabel(activity.label ?? "");
  };
  const commitEdit = () => {
    if (editingId) updatePracticeActivity(editingId, { label: editingLabel });
    setEditingId(null);
    setEditingLabel("");
  };
  const cancelEdit = () => { setEditingId(null); setEditingLabel(""); };
  const removeActivity = (id: string) => {
    if (typeof window !== "undefined" && !window.confirm("Delete this logged activity? This only removes it from your local practice log.")) return;
    if (editingId === id) cancelEdit();
    deletePracticeActivity(id);
  };

  const visible = activities.slice(0, visibleCount);
  const older = Object.values(history).reduce((sum, day) => ({ entries: sum.entries + day.entries, seconds: sum.seconds + day.seconds }), { entries: 0, seconds: 0 });
  const removeOlder = () => {
    if (window.confirm("Delete the totals of your older sessions? Your streak and past minutes will no longer include them.")) deletePracticeHistory();
  };

  return (
    <section className="practice-log-card" id="ctx-practice-log" aria-labelledby="practice-log-title">
      <header className="list-card-head">
        <div><span className="card-kicker"><ListChecks size={14} /> Practice log</span><h2 id="practice-log-title">Every session, on this device.</h2></div>
        <span className="local-chip"><Archive size={12} /> Local</span>
      </header>
      {activities.length === 0 ? (
        <EmptyInsight text="Finish a tuner, metronome, tone generator or analysis session to start this log." />
      ) : (
        <>
          <ul className="practice-log-list">
            {visible.map((activity) => (
              <li key={activity.id} className="practice-log-row">
                <span className="practice-log-dot" style={{ "--dot-color": ACTIVITY_COLORS[activity.type] } as CSSProperties} aria-hidden="true" />
                <div className="practice-log-detail">
                  {editingId === activity.id ? (
                    <input
                      className="practice-log-edit-input"
                      value={editingLabel}
                      onChange={(event) => setEditingLabel(event.target.value)}
                      onKeyDown={(event) => { if (event.key === "Enter") commitEdit(); if (event.key === "Escape") cancelEdit(); }}
                      placeholder="Label this session"
                      maxLength={80}
                      aria-label={`Rename ${ACTIVITY_LABELS[activity.type]} session`}
                      autoFocus
                    />
                  ) : (
                    <strong>{activity.label || ACTIVITY_LABELS[activity.type]}</strong>
                  )}
                  <span>{ACTIVITY_LABELS[activity.type]} · {minuteLabel(activity.seconds)} · {activityTimeLabel(activity.capturedAt)}{activity.notes?.length ? ` · ${activity.notes.slice(0, 4).join(", ")}` : ""}</span>
                </div>
                {editingId === activity.id ? (
                  <span className="practice-log-actions">
                    <button type="button" onClick={commitEdit} aria-label="Save name"><Check size={13} /></button>
                    <button type="button" onClick={cancelEdit} aria-label="Cancel edit"><X size={13} /></button>
                  </span>
                ) : (
                  <span className="practice-log-actions">
                    <button type="button" onClick={() => startEdit(activity)} aria-label={`Rename this ${ACTIVITY_LABELS[activity.type]} session`}><Pencil size={13} /></button>
                    <button type="button" onClick={() => removeActivity(activity.id)} aria-label={`Delete this ${ACTIVITY_LABELS[activity.type]} session`}><Trash2 size={13} /></button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {activities.length > visible.length && (
            <button type="button" className="practice-log-more" onClick={() => setVisibleCount((count) => count + PRACTICE_LOG_PAGE_SIZE)}>
              Show {Math.min(PRACTICE_LOG_PAGE_SIZE, activities.length - visible.length)} more
            </button>
          )}
          {older.entries > 0 && activities.length === visible.length && (
            <div className="practice-log-row practice-log-older">
              <span className="practice-log-dot" style={{ "--dot-color": ACTIVITY_COLORS.session } as CSSProperties} aria-hidden="true" />
              <div className="practice-log-detail"><strong>Older sessions</strong><span>{older.entries} · {minuteLabel(older.seconds)} · daily totals</span></div>
              <span className="practice-log-actions"><button type="button" onClick={removeOlder} aria-label="Delete older session totals"><Trash2 size={13} /></button></span>
            </div>
          )}
        </>
      )}
    </section>
  );
}

type CoachPlan = {
  coachName: string;
  studentName: string;
  focus: string;
  assignment: string;
  checkIn: string;
  capabilities: string[];
};

const COACH_PLAN_KEY = "bocal-coach-plan-v1";
const COACH_CAPABILITIES = ["Pitch and tuning", "Rhythm and pulse", "Technique and fingering", "Repertoire goals", "Reflection and next step"];
const EMPTY_COACH_PLAN: CoachPlan = { coachName: "", studentName: "", focus: "", assignment: "", checkIn: "", capabilities: COACH_CAPABILITIES };

function CoachBoard() {
  const [plan, setPlan] = useState<CoachPlan>(() => {
    if (typeof window === "undefined") return EMPTY_COACH_PLAN;
    try {
      const stored = JSON.parse(localStorage.getItem(COACH_PLAN_KEY) ?? "null");
      if (!stored || typeof stored !== "object") return EMPTY_COACH_PLAN;
      const plan: CoachPlan = { ...EMPTY_COACH_PLAN };
      for (const field of ["coachName", "studentName", "focus", "assignment", "checkIn"] as const) if (typeof stored[field] === "string") plan[field] = stored[field];
      if (Array.isArray(stored.capabilities)) plan.capabilities = stored.capabilities.filter((item: unknown) => typeof item === "string");
      return plan;
    } catch { return EMPTY_COACH_PLAN; }
  });
  const [saved, setSaved] = useState(false);

  const update = (field: keyof Omit<CoachPlan, "capabilities">, value: string) => setPlan((current) => ({ ...current, [field]: value }));
  const toggleCapability = (capability: string) => setPlan((current) => ({ ...current, capabilities: current.capabilities.includes(capability) ? current.capabilities.filter((item) => item !== capability) : [...current.capabilities, capability] }));
  const save = () => {
    try { localStorage.setItem(COACH_PLAN_KEY, JSON.stringify(plan)); } catch { /* Optional local coach plan storage. */ }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  };
  const exportPlan = () => {
    const payload = JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), ...plan }, null, 2);
    // Same path as every other export: a plain download link does nothing in
    // the Android app, which needs its own Save As screen.
    void saveOrShareFile(new File([payload], "bocal-coach-brief.json", { type: "application/json" }));
  };

  return (
    <section className="coach-board" aria-labelledby="coach-board-title">
      <header className="coach-board-head"><div><span className="card-kicker"><UserRound size={14} /> Coach mode · local board</span><h2 id="coach-board-title">Keep the human thread.</h2><p>Plan an assignment, review evidence, and export a compact brief. Bocal does not pretend to sync student data until an account and consent model exist.</p></div><span className="local-chip"><ClipboardCheck size={12} /> Private on this device</span></header>
      <div className="coach-form-grid">
        <label><span>Coach</span><input value={plan.coachName} onChange={(event) => update("coachName", event.target.value)} placeholder="Name" /></label>
        <label><span>Player</span><input value={plan.studentName} onChange={(event) => update("studentName", event.target.value)} placeholder="Name" /></label>
        <label><span>Next check-in</span><input type="date" value={plan.checkIn} onChange={(event) => update("checkIn", event.target.value)} /></label>
        <label><span>Current focus</span><input value={plan.focus} onChange={(event) => update("focus", event.target.value)} placeholder="e.g. steady attacks" /></label>
        <label className="coach-assignment"><span>Assignment</span><textarea value={plan.assignment} onChange={(event) => update("assignment", event.target.value)} placeholder="What should the player do before the next check-in?" /></label>
      </div>
      <div className="coach-capabilities"><span>What the review covers</span>{COACH_CAPABILITIES.map((capability) => <button key={capability} className={plan.capabilities.includes(capability) ? "is-active" : ""} onClick={() => toggleCapability(capability)}>{plan.capabilities.includes(capability) ? <Check size={13} /> : <CircleDot size={13} />}{capability}</button>)}</div>
      <div className="coach-actions"><button className="button secondary" onClick={save}><Save size={14} /> {saved ? "Saved" : "Save coach plan"}</button><button className="button secondary" onClick={exportPlan}><Share2 size={14} /> Export brief</button></div>
    </section>
  );
}

function SkillRatingCard({
  rating,
  onOpenTuner,
  onOpenSax,
  onOpenPulse,
}: {
  rating: ReturnType<typeof calculateSkillRating>;
  onOpenTuner: () => void;
  onOpenSax: () => void;
  onOpenPulse: () => void;
}) {
  const statusLabel = rating.status === "unrated" ? "Unrated" : rating.status === "provisional" ? "Provisional" : "Established";
  return (
    <section className="skill-rating-card">
      <header>
        <div><span className="card-kicker"><Gauge size={14} /> Bocal skill rating · {rating.formulaVersion}</span><h2>Your score, explained.</h2><p>Bocal scores only the work recorded on this device. Open the details to see the formula and what is still missing. It does not try to judge expression, tone colour, sight-reading or repertoire.</p></div>
        <span className={`rating-status is-${rating.status}`}>{statusLabel}</span>
      </header>

      <div className="rating-overview">
        <div className="rating-number"><strong>{rating.rating ?? "—"}</strong><span>{rating.level} benchmark</span><small>{rating.rating === null ? "A provisional score starts after 75 accepted pitch frames" : `${rating.confidence}% data coverage`}</small></div>
        <div className="rating-confidence">
          <div><span>Evidence coverage</span><strong>{rating.confidence}%</strong></div>
          <i><b style={{ width: `${rating.confidence}%` }} /></i>
          <p>This shows how much practice data the score is based on. More coverage makes the score better supported; it does not add bonus points.</p>
        </div>
        <div className="rating-evidence">
          <span><strong>{rating.evidence.tunerSessions}</strong> tuner sessions</span>
          <span><strong>{rating.evidence.acceptedPitchFrames}</strong> pitch frames</span>
          <span><strong>{rating.evidence.fingeringAttempts}</strong> fingering checks</span>
          <span><strong>{rating.evidence.rhythmHits}</strong> rhythm taps</span>
          <span><strong>{rating.evidence.distinctNotes}</strong> distinct notes</span>
        </div>
      </div>

      <div className="rating-dimensions">
        {rating.dimensions.map((dimension) => (
          <article key={dimension.id}>
            <div><span>{dimension.label} · {Math.round(dimension.weight * 100)}%</span><strong>{dimension.score ?? "—"}</strong></div>
            <i><b style={{ width: `${dimension.score ?? 0}%` }} /></i>
            <small>{dimension.evidence}</small>
          </article>
        ))}
      </div>

      <div className="rating-actions">
        <button onClick={onOpenTuner}><Headphones size={15} /> Measure pitch</button>
        <button onClick={onOpenSax}><Music2 size={15} /> Test fingering</button>
        <button onClick={onOpenPulse}><Waves size={15} /> Measure rhythm</button>
      </div>

      <details className="rating-formula">
        <summary>Show the exact scoring rules</summary>
        <p><strong>Rating = 400 + 16 × measured weighted score.</strong> Bocal leaves a category out until there is enough data for it. The categories that do have enough data are reweighted for a provisional score.</p>
        <ul>{rating.dimensions.map((dimension) => <li key={dimension.id}><span>{dimension.label}</span><code>{dimension.formula}</code></li>)}</ul>
        <p>A score becomes established after 3 tuner sessions, 600 accepted frames, 30 fingering checks, 64 rhythm taps and 18 different notes. The same saved data always produces the same result. These are Bocal benchmarks, not a ranking against other players.</p>
      </details>
    </section>
  );
}

function PracticeItem({ id, title, detail, time, done, active, onToggle }: { id: string; title: string; detail: string; time: string; done: boolean; active?: boolean; onToggle: (id: string) => void }) {
  return <button className={`practice-item ${active ? "is-active" : ""} ${done ? "is-done" : ""}`} onClick={() => onToggle(id)}><span className="complete-dot">{done ? <Check size={14} /> : active ? <Play size={12} fill="currentColor" /> : null}</span><div><strong>{title}</strong><span>{detail}</span></div><small><Clock3 size={12} /> {time}</small></button>;
}

function RepertoireRow({ title, meta, progress, status, onProgress, onStatus }: { title: string; meta: string; progress: number; status: string; onProgress?: (progress: number) => void; onStatus?: () => void }) {
  return <div className="repertoire-row"><span className="album-tile"><Music2 size={17} /></span><div><strong>{title}</strong><small>{meta}</small><span className="repertoire-progress"><i style={{ width: `${progress}%` }} /></span>{onProgress && <input className="repertoire-slider" type="range" min="0" max="100" step="5" value={progress} onChange={(event) => onProgress(Number(event.target.value))} aria-label={`${title} progress`} />}</div><button className="repertoire-status" onClick={onStatus} disabled={!onStatus}>{status}</button></div>;
}


function EmptyInsight({ text }: { text: string }) {
  return <p className="practice-empty-insight"><CircleDot size={14} /> {text}</p>;
}
