"use client";
import "./native-bridge";
import "./styles/dock-clarity.css";

import {
  AudioWaveform,
  ChevronDown,
  Clock3,
  Columns4,
  Crosshair,
  Guitar,
  LockKeyhole,
  Mic2,
  MoreHorizontal,
  Music2,
  Moon,
  Pause,
  Play,
  Settings2,
  Sun,
  Timer,
  Wind,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnalysisView } from "./AnalysisView";
import { ArcDock } from "./ArcDock";
import { dockShape } from "./arc-dock-geometry";
import { revealSection } from "./context-scroll";
import { HOST_OPEN_EVENT, SESSIONS_EVENT, hostDestination, useWidgetSnapshotPublisher, type HostDestination } from "./widget-snapshot";
import {
  contextKeyFor,
  contextSeatsFor,
  hasTunerButton,
  parseContextSeats,
  resolveContextSeat,
  serialiseContextSeats,
  type WorkspaceMode,
} from "./context-seats";
import {
  BOCAL_ONBOARDING_KEY,
  InstrumentPickerExperience,
  OnboardingGuide,
} from "./InstrumentExperience";
import { GuitarStudio } from "./GuitarStudio";
import { HarmonicaChart } from "./HarmonicaChart";
import { VocalStudio } from "./VocalStudio";
import { CallAndResponse } from "./CallAndResponse";
import { useModalFocus } from "./useModalFocus";
import { DownloadCenter,type RailSide, type Theme } from "./DownloadCenter";
import { TunerView } from "./TunerView";
import { useTuner } from "./useTuner";
import { usePersistedSetting } from "./usePersistedSetting";
import {
  DAMPING_ORDER,
  SENSITIVITY_ORDER,
  type Damping,
  type Sensitivity,
} from "./pitch-engine";
import { INSTRUMENTS, isInstrumentId, type InstrumentId, type InstrumentProfile } from "./instruments";
import {
  NOTATION_SYSTEMS,
  type NotationSystem,
} from "./notation";
import { PracticeView, PulseView } from "./PracticeTools";
import { importTimerSessions } from "./practice-data";
import { finishPracticeTimer, loadPracticeTimer, practiceTimerStatus, savePracticeTimer, type PracticeTimer } from "./practice-timer";
import { reportRuntimeStatus } from "./runtime-status";
import {
  loadCustomTemperamentCents,
  serializeCustomTemperamentCents,
  REFERENCE_HZ_DEFAULT,
  REFERENCE_HZ_MAX,
  REFERENCE_HZ_MIN,
  TEMPERAMENT_PROFILES,
  type TemperamentId,
  type TuningOptions,
} from "./tuning";
import {
  CONTEXT_SEATS_KEY,
  CUSTOM_TEMPERAMENT_STORAGE_KEY,
  DAMPING_STORAGE_KEY,
  DISPLAY_MODE_STORAGE_KEY,
  HISTORY_MODE_STORAGE_KEY,
  INSTRUMENT_STORAGE_KEY,
  KEY_CENTRE_MODE_STORAGE_KEY,
  NAVIGATION_SIDE_STORAGE_KEY,
  NOTATION_STORAGE_KEY,
  PRECISION_STORAGE_KEY,
  REFERENCE_HZ_STORAGE_KEY,
  SENSITIVITY_STORAGE_KEY,
  PRACTICE_TIMER_STORAGE_KEY,
  TEMPERAMENT_KEY_STORAGE_KEY,
  TEMPERAMENT_STORAGE_KEY,
  THEME_STORAGE_KEY,
  TONIC_STORAGE_KEY,
} from "./storage-keys";

// The Android WebView shell (WP7) exposes this bridge as `window.bocalHost`.
// Declared here so the web app can call it defensively ahead of that work
// landing -- every call is optional-chained, so nothing breaks in the
// browser preview or before the native side ships the interface.
const SaxophoneLab = dynamic(
  () => import("./SaxophoneLab").then((module) => module.SaxophoneLab),
  { ssr: false },
);

type Mode = WorkspaceMode;

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = (seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

// Pulse is the metronome, so it gets a timer; Analyze draws the sound, so it
// gets a waveform. The Lab icon follows the instrument (see navIconFor).
const navItems: { id: Mode; label: string; icon: typeof Crosshair }[] = [
  { id: "tune", label: "Tune", icon: Crosshair },
  { id: "sax", label: "Lab", icon: Wind },
  { id: "pulse", label: "Pulse", icon: Timer },
  { id: "analyze", label: "Analyze", icon: AudioWaveform },
  { id: "practice", label: "Practice", icon: Music2 },
];

/** The same glyph the header's instrument picker shows, so the Lab seat matches the instrument. Keep the two in step. */
function instrumentIconFor(instrument: InstrumentProfile): typeof Crosshair {
  if (instrument.id === "guitar") return Guitar;
  if (instrument.id === "vocal") return Mic2;
  if (instrument.labTier === "harmonica") return Columns4;
  return Wind;
}

function navIconFor(itemId: Mode, instrument: InstrumentProfile): typeof Crosshair {
  if (itemId === "sax") return instrumentIconFor(instrument);
  return navItems.find((item) => item.id === itemId)?.icon ?? Crosshair;
}

/**
 * The "sax" nav item's label used to be a hard-coded "3D lab", shown for
 * every instrument including flute, clarinet, bassoon (chart-only -- the
 * chart lab's own header literally says "No 3D model exists yet") and
 * guitar (a 2D chord studio, not a lab at all) -- a11y-ux.md finding
 * "'3D lab' is the tab name for four instruments that have no 3D model".
 * Derived from `labTier` instead so the nav agrees with what's actually
 * behind the tab.
 */
//
// The tab then took a different name per instrument (Lab, Chart, Vocal,
// Strings) while the guide called it Learn, so players met several names for
// one place. It is now "Lab" for every instrument; the page heading inside
// says what the Lab holds for that instrument (a 3D model, a chart, a chord
// studio).
function navLabelFor(itemId: Mode): string {
  return navItems.find((item) => item.id === itemId)?.label ?? "";
}

const CUSTOM_TEMPERAMENT_FALLBACK = loadCustomTemperamentCents(null);
const EMPTY_SEATS: Record<string, string> = {};

export default function Home() {
  const [mode, setMode] = useState<Mode>("tune");
  const [instrumentId, setInstrumentId] = useState<InstrumentId>("alto-sax");
  const [instrumentPickerOpen, setInstrumentPickerOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [downloadCenterOpen, setDownloadCenterOpen] = useState(false);
  const [railSide, setRailSide] = useState<RailSide>("left");
  const [theme, setTheme] = useState<Theme>("dark");
  const [notation, setNotation] = usePersistedSetting<NotationSystem>(
    NOTATION_STORAGE_KEY,
    (raw) => (raw && raw in NOTATION_SYSTEMS ? (raw as NotationSystem) : undefined),
    "western",
  );
  const [saTonic, setSaTonic] = usePersistedSetting<number>(
    TONIC_STORAGE_KEY,
    (raw) => {
      const value = Number(raw);
      return Number.isInteger(value) && value >= 0 && value < 12 ? value : undefined;
    },
    0,
  );
  const [referenceHz, setReferenceHz] = usePersistedSetting<number>(
    REFERENCE_HZ_STORAGE_KEY,
    (raw) => {
      const value = Number(raw);
      return Number.isFinite(value) && value >= REFERENCE_HZ_MIN && value <= REFERENCE_HZ_MAX ? value : undefined;
    },
    REFERENCE_HZ_DEFAULT,
  );
  const [temperament, setTemperament] = usePersistedSetting<TemperamentId>(
    TEMPERAMENT_STORAGE_KEY,
    (raw) => (raw && raw in TEMPERAMENT_PROFILES ? (raw as TemperamentId) : undefined),
    "equal",
  );
  const [temperamentKeyPc, setTemperamentKeyPc] = usePersistedSetting<number>(
    TEMPERAMENT_KEY_STORAGE_KEY,
    (raw) => {
      const value = Number(raw);
      return Number.isInteger(value) && value >= 0 && value < 12 ? value : undefined;
    },
    0,
  );
  const [customCents, setCustomCents] = usePersistedSetting<number[]>(
    CUSTOM_TEMPERAMENT_STORAGE_KEY,
    (raw) => loadCustomTemperamentCents(raw),
    CUSTOM_TEMPERAMENT_FALLBACK,
    serializeCustomTemperamentCents,
  );
  const [sensitivity, setSensitivity] = usePersistedSetting<Sensitivity>(
    SENSITIVITY_STORAGE_KEY,
    (raw) => (raw && (SENSITIVITY_ORDER as string[]).includes(raw) ? (raw as Sensitivity) : undefined),
    "medium",
  );
  const [damping, setDamping] = usePersistedSetting<Damping>(
    DAMPING_STORAGE_KEY,
    (raw) => (raw && (DAMPING_ORDER as string[]).includes(raw) ? (raw as Damping) : undefined),
    "normal",
  );
  const [precision, setPrecision] = usePersistedSetting<"standard" | "fine" | "ultra">(
    PRECISION_STORAGE_KEY,
    (raw) => (raw === "standard" || raw === "fine" || raw === "ultra" ? raw : undefined),
    "fine",
  );
  const [historyMode, setHistoryMode] = usePersistedSetting<"line" | "staff">(
    HISTORY_MODE_STORAGE_KEY,
    (raw) => (raw === "line" || raw === "staff" ? raw : undefined),
    "line",
  );
  // Which pitch space the "Key centre" and "Sa is" pickers show/store their
  // pitch class in. tuning.ts's readingFor/targetHzFor always want a
  // *concert* pitch class (temperamentKeyPc keeps storing that, unchanged),
  // but a transposing player thinks in their own written key -- see
  // tuner.md's "Key centre and Sa is ... neither says so" finding.
  const [keyCentreMode, setKeyCentreMode] = usePersistedSetting<"concert" | "written">(
    KEY_CENTRE_MODE_STORAGE_KEY,
    (raw) => (raw === "concert" || raw === "written" ? raw : undefined),
    "concert",
  );
  // Written/concert readout toggle (Calibration): flips the primary note
  // name, the staff and the pitch-history staff mode between the player's
  // written pitch and concert pitch. Independent of keyCentreMode above,
  // which is about which pitch space a *picker* stores its value in, not
  // which one the live readout displays.
  const [displayMode, setDisplayMode] = usePersistedSetting<"written" | "concert">(
    DISPLAY_MODE_STORAGE_KEY,
    (raw) => (raw === "written" || raw === "concert" ? raw : undefined),
    "written",
  );
  const [keyboardHelpOpen, setKeyboardHelpOpen] = useState(false);
  const [practiceTimer, setPracticeTimer] = useState<PracticeTimer | null>(null);
  const sessionActive = practiceTimer !== null;
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const instrument = INSTRUMENTS[instrumentId];
  const tuningOptions = useMemo<TuningOptions>(
    () => ({ referenceHz, temperament, keyPc: temperamentKeyPc, customCents }),
    [referenceHz, temperament, temperamentKeyPc, customCents],
  );
  const tuner = useTuner(instrument, {
    sensitivity,
    damping,
    tuning: tuningOptions,
    historyMode,
    precision,
    displayMode,
  });
  // The dock's second level: two segments where the screen has two real
  // modes (context-seats.ts decides where). The last segment per workspace is
  // remembered; the tuner's Written / Concert segments are the existing
  // readout setting, so they are not stored a second time.
  const [storedSeats, setStoredSeats] = usePersistedSetting<Record<string, string>>(
    CONTEXT_SEATS_KEY,
    parseContextSeats,
    EMPTY_SEATS,
    serialiseContextSeats,
  );
  const seatKey = contextKeyFor(mode, instrument);
  const seatGroup = contextSeatsFor(mode, instrument);
  const seatValue = seatKey === null ? undefined : seatKey === "tune:pitch" ? displayMode : resolveContextSeat(seatKey, storedSeats);
  const setSeatValue = useCallback(
    (key: string | null, value: string) => {
      if (key === null) return;
      if (key === "tune:pitch") {
        if (value === "written" || value === "concert") setDisplayMode(value);
        return;
      }
      setStoredSeats((current) => (current[key] === value ? current : { ...current, [key]: value }));
    },
    [setDisplayMode, setStoredSeats],
  );

  useEffect(() => {
    let shouldOpen = true;
    try {
      shouldOpen = localStorage.getItem(BOCAL_ONBOARDING_KEY) !== "complete";
    } catch {
      shouldOpen = true;
    }
    const timer = window.setTimeout(() => setOnboardingOpen(shouldOpen), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY);
        const next: Theme = saved === "light" || saved === "dark"
          ? saved
          : document.documentElement.dataset.theme === "light"
            ? "light"
            : "dark";
        setTheme(next);
        document.documentElement.dataset.theme = next;
        document.documentElement.style.colorScheme = next;
        window.bocalHost?.setTheme?.(next);
      } catch {
        // Dark remains the dependable default if browser storage is unavailable.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem(NAVIGATION_SIDE_STORAGE_KEY);
        if (saved === "left" || saved === "right") setRailSide(saved);
      } catch {
        // The navigation remains on the left when device storage is unavailable.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem(INSTRUMENT_STORAGE_KEY);
        if (isInstrumentId(saved)) setInstrumentId(saved);
      } catch {
        // Bocal opens on the alto when device storage is unavailable.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Repaints the frozen pitch-history graph the moment the theme changes
  // even while not listening (colours are read straight off the DOM), the
  // same behaviour the old combined loader/paintHistory effect had when
  // `theme` was one of its dependencies.
  useEffect(() => {
    tuner.history.repaint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);

  // The practice timer. Its start time is stored, so a running timer carries
  // on after the page or the app closes (practice-timer.ts).
  useEffect(() => {
    const restore = () => setPracticeTimer(loadPracticeTimer());
    const first = window.setTimeout(() => {
      importTimerSessions();
      restore();
    }, 0);
    // Another tab started or stopped it.
    const follow = (event: StorageEvent) => {
      if (event.key === PRACTICE_TIMER_STORAGE_KEY) restore();
    };
    window.addEventListener("storage", follow);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("storage", follow);
    };
  }, []);

  useEffect(() => {
    if (!practiceTimer) return;
    let current = practiceTimer;
    let savedAt = practiceTimer.seenAt;
    const tick = () => {
      const now = Date.now();
      const status = practiceTimerStatus(current, now);
      if (!status.running) {
        finishPracticeTimer(current, status.endedAt);
        setPracticeTimer(null);
        setSessionSeconds(0);
        reportRuntimeStatus("Your practice timer stopped when Bocal was last open.");
        return;
      }
      setSessionSeconds(status.seconds);
      current = { ...current, seenAt: now };
      if (now - savedAt >= 15_000) {
        savedAt = now;
        savePracticeTimer(current);
      }
    };
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [practiceTimer]);

  const toggleSession = () => {
    const now = Date.now();
    if (practiceTimer) {
      finishPracticeTimer(practiceTimer, now);
      setPracticeTimer(null);
      window.dispatchEvent(new Event(SESSIONS_EVENT));
    } else {
      const started = { startedAt: now, seenAt: now };
      savePracticeTimer(started);
      setPracticeTimer(started);
    }
    setSessionSeconds(0);
  };

  const selectMode = useCallback((nextMode: Mode) => {
    if (nextMode !== "tune" && tuner.isBusy()) tuner.stop();
    setMode(nextMode);
  }, [tuner]);

  // The header picker is the only instrument chooser.
  const chooseInstrument = useCallback(
    (nextId: InstrumentId) => {
      if (nextId === instrumentId) {
        setInstrumentPickerOpen(false);
        return;
      }
      if (tuner.isBusy()) tuner.stop();
      setInstrumentId(nextId);
      setInstrumentPickerOpen(false);
      try {
        localStorage.setItem(INSTRUMENT_STORAGE_KEY, nextId);
      } catch {
        // The choice still applies for this visit.
      }
    },
    [instrumentId, tuner],
  );

  // Each workspace opens at its top. Without this, leaving a long page and
  // coming back kept the old scroll offset, so a workspace could open part
  // way down with its main controls off screen.
  // Exception: a home-screen widget that asked for one section of the page.
  const landOnSectionRef = useRef(false);
  useEffect(() => {
    if (landOnSectionRef.current) landOnSectionRef.current = false;
    else window.scrollTo(0, 0);
  }, [mode]);

  // Android Back (WebAppScreen.kt calls window.bocalBack): close the open
  // dialog first, then step back to Tune from any other workspace. Only on
  // Tune with nothing open does it return false, so the shell may close.
  const backRef = useRef<() => boolean>(() => false);
  useEffect(() => {
    backRef.current = () => {
      if (keyboardHelpOpen) setKeyboardHelpOpen(false);
      else if (downloadCenterOpen) setDownloadCenterOpen(false);
      else if (instrumentPickerOpen) setInstrumentPickerOpen(false);
      else if (onboardingOpen) setOnboardingOpen(false);
      else if (mode !== "tune") selectMode("tune");
      else return false;
      return true;
    };
  });
  useEffect(() => {
    window.bocalBack = () => backRef.current();
    return () => {
      delete window.bocalBack;
    };
  }, []);

  // The Android home-screen widgets: keep their summary current, and open the
  // workspace a widget was tapped for. The shell holds the request until the
  // page takes it, so a cold start and a tap on a running app both land here.
  useWidgetSnapshotPublisher({
    instrumentId,
    labLabel: navLabelFor("sax"),
    referenceHz,
    temperament: TEMPERAMENT_PROFILES[temperament]?.label ?? TEMPERAMENT_PROFILES.equal.label,
  });
  const openDestinationRef = useRef<(destination: HostDestination) => void>(() => {});
  useEffect(() => {
    openDestinationRef.current = (destination) => {
      landOnSectionRef.current = Boolean(destination.section) && destination.mode !== mode;
      selectMode(destination.mode);
      if (destination.section) revealSection(destination.section, { focus: true });
    };
  });
  useEffect(() => {
    const take = () => {
      const destination = hostDestination(window.bocalHost?.takeOpenRequest?.());
      if (destination) openDestinationRef.current(destination);
    };
    window.addEventListener(HOST_OPEN_EVENT, take);
    const timer = window.setTimeout(take, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(HOST_OPEN_EVENT, take);
    };
  }, []);

  const completeOnboarding = () => {
    try { localStorage.setItem(BOCAL_ONBOARDING_KEY, "complete"); } catch { /* The guide can close without storage. */ }
    setOnboardingOpen(false);
  };

  // Keyboard access for pointer/keyboard devices (ChromeOS, laptops,
  // foldables docked to a keyboard). Digits jump straight to a destination;
  // arrows walk the nav. Suppressed while typing so the lesson-note textarea
  // and any future text input keep their keys.
  //
  // Arrow-nav used to fire globally, which stole ArrowLeft/ArrowRight from
  // every radiogroup and tablist inside a workspace (notation switch,
  // sensitivity/damping pickers, the tone generator's tabs) and from the
  // lab's own note browser -- focusing a radio and pressing the ARIA-mandated
  // arrow key changed the whole page instead of the radio (a11y-ux.md
  // finding "Global ArrowLeft/ArrowRight workspace switcher steals arrow
  // keys"). It's now suppressed whenever focus sits inside a role=radiogroup
  // / role=tablist / .note-browser (the lab's note browser lives outside
  // this file, but its own arrow handlers now stopPropagation -- see
  // fingering-fidelity's WP5), and additionally only runs at all in
  // `mode !== "sax"` so the 3D lab and chart labs get their arrow keys back
  // for stepping through notes.
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
    };
    const isInsideOwnArrowHandler = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(el?.closest('[role="radiogroup"], [role="tablist"], .note-browser, .note-scroll'));
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") {
        if (keyboardHelpOpen) setKeyboardHelpOpen(false);
        else if (downloadCenterOpen) setDownloadCenterOpen(false);
        else if (instrumentPickerOpen) setInstrumentPickerOpen(false);
        else if (onboardingOpen) setOnboardingOpen(false);
        else return;
        event.preventDefault();
        return;
      }
      if (isTyping(event.target)) return;
      if (instrumentPickerOpen || onboardingOpen || downloadCenterOpen || keyboardHelpOpen) return;

      const digit = Number(event.key);
      if (Number.isInteger(digit) && digit >= 1 && digit <= navItems.length) {
        event.preventDefault();
        selectMode(navItems[digit - 1].id);
        return;
      }
      if (event.key === "?" && !isInsideOwnArrowHandler(event.target)) {
        event.preventDefault();
        setKeyboardHelpOpen(true);
        return;
      }
      if (mode === "sax") return;
      if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && !isInsideOwnArrowHandler(event.target)) {
        const index = navItems.findIndex((item) => item.id === mode);
        if (index < 0) return;
        event.preventDefault();
        const step = event.key === "ArrowRight" ? 1 : -1;
        selectMode(navItems[(index + step + navItems.length) % navItems.length].id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [downloadCenterOpen, instrumentPickerOpen, keyboardHelpOpen, mode, onboardingOpen, selectMode]);

  const chooseRailSide = (side: RailSide) => {
    setRailSide(side);
    try { localStorage.setItem(NAVIGATION_SIDE_STORAGE_KEY, side); } catch { /* The preference still applies for this visit. */ }
  };

  const chooseTheme = (next: Theme) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    window.bocalHost?.setTheme?.(next);
    try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* The preference still applies for this visit. */ }
  };

  const chooseCustomCent = useCallback((degreeIndex: number, value: number) => {
    setCustomCents((current) => {
      const next = current.slice();
      next[degreeIndex] = Number.isFinite(value) ? Math.max(-100, Math.min(100, value)) : 0;
      if (degreeIndex === 0) next[0] = 0;
      return next;
    });
  }, [setCustomCents]);

  return (
    <div className={`app-shell nav-${railSide} dock-${dockShape(Boolean(seatGroup), hasTunerButton(mode))}`}>
      <a className="skip-to-content" href="#bocal-main">Skip to content</a>
      <aside className="side-rail" aria-label="Primary navigation">
        <button className="brand-mark" onClick={() => selectMode("tune")} aria-label="Bocal home">
          <span className="brand-glyph" aria-hidden="true" />
          <span className="brand-logotype" aria-hidden="true" />
        </button>

        <nav className="rail-nav">
          {navItems.map((item, index) => {
            const Icon = navIconFor(item.id, instrument);
            return (
              <button
                key={item.id}
                className={`rail-button ${mode === item.id ? "is-active" : ""}`}
                onClick={() => selectMode(item.id)}
                aria-current={mode === item.id ? "page" : undefined}
                aria-keyshortcuts={String(index + 1)}
                title={`${navLabelFor(item.id)} (${index + 1})`}
              >
                <Icon size={19} />
                <span>{navLabelFor(item.id)}</span>
              </button>
            );
          })}
        </nav>

        <div className="rail-footer">
          <div className="privacy-dot"><LockKeyhole size={14} /> Local only</div>
          {/* Was a literal "TU" text glyph -- a leftover initialism that
              meant nothing to a player and didn't match anything else in
              the settings entry points (product.md/a11y-ux.md). A plain
              settings icon, same as the top-bar's overflow button. */}
          <button className="avatar" aria-label="Open Bocal settings" onClick={() => setDownloadCenterOpen(true)}><Settings2 size={17} /></button>
        </div>
      </aside>

      <main className="main-stage" id="bocal-main" tabIndex={-1}>
        <header className="top-bar">
          <div className="instrument-picker-wrap">
            <button className="instrument-picker" aria-label="Choose instrument" aria-expanded={instrumentPickerOpen} onClick={() => setInstrumentPickerOpen((value) => !value)}>
              <span className="instrument-icon">{instrument.id === "guitar" ? <Guitar size={18} /> : instrument.id === "vocal" ? <Mic2 size={18} /> : instrument.labTier === "harmonica" ? <Columns4 size={18} /> : <Wind size={18} />}</span>
              <span><small>Instrument</small>{instrument.shortName} · {instrument.pitchLabel}</span>
              <ChevronDown size={16} />
            </button>
          </div>
          <div className="top-actions">
            <div className={`session-clock ${sessionActive ? "is-running" : ""}`}>
              <Clock3 size={15} /> {formatTime(sessionSeconds)}
            </div>
            {/* Names what it does: a practice timer, saved to the Practice log
                when stopped. While it runs the button carries the elapsed
                time, because the separate clock is hidden on phones. */}
            <button className="button secondary session-button" onClick={toggleSession} aria-pressed={sessionActive}>
              {sessionActive ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
              {sessionActive ? <>Stop timer <span className="session-button-time">{formatTime(sessionSeconds)}</span></> : "Start timer"}
            </button>
            <button className="icon-button theme-toggle" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} appearance`} aria-pressed={theme === "light"} onClick={() => chooseTheme(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <button className="icon-button" aria-label="Settings" aria-expanded={downloadCenterOpen} onClick={() => setDownloadCenterOpen(true)}><MoreHorizontal size={20} /></button>
          </div>
        </header>

        {instrumentPickerOpen && <InstrumentPickerExperience open selectedId={instrumentId} onSelect={chooseInstrument} onClose={() => setInstrumentPickerOpen(false)} />}
        {onboardingOpen && <OnboardingGuide open selectedId={instrumentId} onSelect={chooseInstrument} onComplete={completeOnboarding} />}
        {downloadCenterOpen && <DownloadCenter railSide={railSide} onRailSideChange={chooseRailSide} theme={theme} onThemeChange={chooseTheme} onClose={() => setDownloadCenterOpen(false)} onOpenOnboarding={() => { setDownloadCenterOpen(false); setOnboardingOpen(true); }} onOpenKeyboardHelp={() => { setDownloadCenterOpen(false); setKeyboardHelpOpen(true); }} />}
        {keyboardHelpOpen && <KeyboardHelp onClose={() => setKeyboardHelpOpen(false)} />}

        {mode === "tune" && (
          <TunerView
            reading={tuner.reading}
            listening={tuner.listening}
            trackerReading={tuner.trackerReading}
            pitchTrace={tuner.pitchTrace}
            acceptedFrames={tuner.acceptedFrames}
            level={tuner.level}
            sessionSeconds={sessionSeconds}
            micMessage={tuner.micMessage}
            onListen={tuner.start}
            onReference={() => tuner.playReference()}
            lockedTargetMidi={tuner.lockedTargetMidi}
            onLockTarget={tuner.lockTarget}
            onOpenSax={() => selectMode("sax")}
            instrument={instrument}
            notation={notation}
            saTonic={saTonic}
            onNotationChange={setNotation}
            onSaTonicChange={setSaTonic}
            referenceHz={referenceHz}
            temperament={temperament}
            temperamentKeyPc={temperamentKeyPc}
            onReferenceHzChange={setReferenceHz}
            onTemperamentChange={setTemperament}
            onTemperamentKeyPcChange={setTemperamentKeyPc}
            customCents={customCents}
            onCustomCentChange={chooseCustomCent}
            sensitivity={sensitivity}
            onSensitivityChange={setSensitivity}
            damping={damping}
            onDampingChange={setDamping}
            precision={precision}
            onPrecisionChange={setPrecision}
            historyMode={historyMode}
            onHistoryModeChange={setHistoryMode}
            onClearHistory={tuner.history.clear}
            historyCanvasRef={tuner.history.canvasRef}
            keyCentreMode={keyCentreMode}
            onKeyCentreModeChange={setKeyCentreMode}
            displayMode={displayMode}
            onDisplayModeChange={setDisplayMode}
            onPlayPitchPipe={tuner.startPitchPipe}
            onStopPitchPipe={tuner.stopPitchPipe}
            onOpenKeyboardHelp={() => setKeyboardHelpOpen(true)}
          />
        )}
        {mode === "tune" && <CallAndResponse variant="page" instrumentId={instrumentId} notation={notation} saTonic={saTonic} listening={tuner.listening} onListen={tuner.start} micMessage={tuner.micMessage} graph={tuner.vocalGraph} />}
        {mode === "sax" && (instrumentId === "guitar"
          ? <GuitarStudio reading={tuner.reading ? { hz: tuner.reading.hz, cents: tuner.reading.cents, midi: tuner.reading.concertMidi } : null} listening={tuner.listening} onListen={tuner.start} />
          : instrumentId === "vocal"
            ? (
              <VocalStudio
                onOpenTune={() => selectMode("tune")}
                listening={tuner.listening}
                onListen={tuner.start}
                micMessage={tuner.micMessage}
                graph={tuner.vocalGraph}
                notation={notation}
                saTonic={saTonic}
                precision={precision}
                lockedTargetMidi={tuner.lockedTargetMidi}
                playReference={tuner.playReference}
              />
            )
            : instrument.labTier === "harmonica"
              ? <HarmonicaChart instrument={instrument} notation={notation} tonic={saTonic} onBack={() => selectMode("tune")} reading={tuner.reading ? { midi: tuner.reading.concertMidi, cents: tuner.reading.cents } : null} listening={tuner.listening} onListen={tuner.start} seat={seatValue} onSeatChange={(next) => setSeatValue(seatKey, next)} />
              : <SaxophoneLab onBack={() => selectMode("tune")} instrumentId={instrumentId} notation={notation} saTonic={saTonic} seat={seatValue} onSeatChange={(next) => setSeatValue(seatKey, next)} />)}
        {mode === "pulse" && <PulseView tuningOptions={tuningOptions} />}
        {mode === "analyze" && <AnalysisView instrument={instrument} notation={notation} saTonic={saTonic} />}
        {mode === "practice" && (
          <PracticeView
            onOpenTuner={() => selectMode("tune")}
            onOpenSax={() => selectMode("sax")}
            onOpenPulse={() => selectMode("pulse")}
            instrumentId={instrumentId}
          />
        )}
      </main>

<ArcDock
        tabs={navItems.map((item) => ({ id: item.id, label: navLabelFor(item.id), icon: navIconFor(item.id, instrument) }))}
        activeIndex={navItems.findIndex((item) => item.id === mode)}
        onSelectTab={(index) => selectMode(navItems[index].id)}
        segments={seatGroup}
        segmentKey={seatKey}
        segmentValue={seatValue ?? null}
        onSelectSegment={(next) => setSeatValue(seatKey, next)}
        tuner={hasTunerButton(mode) ? { listening: tuner.listening, onToggle: tuner.start } : null}
      />
    </div>
  );
}

function KeyboardHelp({ onClose }: { onClose: () => void }) {
  const modalRef = useModalFocus<HTMLDivElement>();
  return (
    <div className="download-overlay" role="presentation" ref={modalRef}>
      <section className="download-dialog" role="dialog" aria-modal="true" aria-labelledby="keyboard-help-title">
        <header>
          <div><p className="eyebrow">Keyboard shortcuts</p><h2 id="keyboard-help-title">Get around without a pointer.</h2></div>
          <button onClick={onClose} aria-label="Close keyboard shortcuts"><X size={19} /></button>
        </header>
        <section className="settings-panel">
          <ul>
            {navItems.map((item, index) => (
              <li key={item.id}><kbd>{index + 1}</kbd> {item.label}</li>
            ))}
            <li><kbd>←</kbd> <kbd>→</kbd> Switch workspace (outside a lab, or a focused list/tab)</li>
            <li><kbd>?</kbd> Open this dialog</li>
            <li><kbd>Esc</kbd> Close a dialog</li>
          </ul>
        </section>
      </section>
    </div>
  );
}
