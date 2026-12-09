// The phone dock's second level, as data.
//
// The dock's upper arc is a two-segment switch. It appears only where it flips
// between two real modes of the screen on display, and nowhere else (decided
// with the owner, December 2026):
//   - Tune, for a transposing instrument: Written / Concert readout.
//   - Lab, for a saxophone: Learn / Challenge.
//   - Lab, for the chromatic harmonica: Slide out / Slide in.
// Every other workspace and instrument gets the tab bar alone. This module is
// the single place that says so; page.tsx renders it and hands the chosen
// segment to the workspace.
//
// Pure on purpose (no React, no DOM, no storage) so a plain node test can walk
// every workspace against every instrument.

import type { InstrumentId } from "./instruments";

export type WorkspaceMode = "tune" | "sax" | "pulse" | "analyze" | "practice";

export const WORKSPACE_MODES: readonly WorkspaceMode[] = ["tune", "sax", "pulse", "analyze", "practice"];

export type Seat = {
  /** Stable id; this is the value stored for the workspace and handed to the view. */
  id: string;
  /** What the segment shows. Ten characters at most, so it fits its segment. */
  label: string;
  /** Longer hover text. */
  title?: string;
};

export type SeatGroup = {
  /** Accessible name of the two-segment group. */
  name: string;
  seats: [Seat, Seat];
};

export const MAX_SEAT_LABEL_LENGTH = 10;

type Workspace = {
  /** Every value that may be stored for this workspace. */
  values: readonly string[];
  /** True when the value is stored elsewhere (the tuner's written/concert setting has its own key). */
  external?: boolean;
};

const WORKSPACES: Record<string, Workspace> = {
  "tune:pitch": { values: ["written", "concert"], external: true },
  "lab:sax": { values: ["learn", "challenge"] },
  "lab:chromatic": { values: ["out", "in"] },
};

/** Keys the persisted map may hold. Older keys (pulse, analyze, ...) are dropped on read. */
export const CONTEXT_SEAT_KEYS: readonly string[] = Object.keys(WORKSPACES).filter((key) => !WORKSPACES[key].external);

type SeatInstrument = { id: InstrumentId; writtenOffset: number; labTier: string };

/** The workspace a (mode, instrument) pair is showing, as a storage key, or null when it has no second level. */
export function contextKeyFor(mode: WorkspaceMode, instrument: SeatInstrument): string | null {
  if (mode === "tune") return instrument.writtenOffset !== 0 ? "tune:pitch" : null;
  if (mode !== "sax") return null;
  if (instrument.id === "chromatic-harmonica") return "lab:chromatic";
  if (instrument.labTier === "fingering") return "lab:sax";
  return null;
}

const GROUPS: Record<string, SeatGroup> = {
  "tune:pitch": {
    name: "Readout pitch",
    seats: [
      { id: "written", label: "Written", title: "Show the note you read on the page" },
      { id: "concert", label: "Concert", title: "Show the pitch that actually sounds" },
    ],
  },
  "lab:sax": {
    name: "Lab mode",
    seats: [
      { id: "learn", label: "Learn", title: "Pick a note and see its fingering" },
      { id: "challenge", label: "Challenge", title: "Build the fingering for a note you are given" },
    ],
  },
  "lab:chromatic": {
    name: "Slide button",
    seats: [
      { id: "out", label: "Slide out", title: "Slide out: the plain notes" },
      { id: "in", label: "Slide in", title: "Slide in: every note a semitone up" },
    ],
  },
};

/** The two segments for the screen on display, or null when the dock is the tab bar alone. */
export function contextSeatsFor(mode: WorkspaceMode, instrument: SeatInstrument): SeatGroup | null {
  const key = contextKeyFor(mode, instrument);
  return key ? GROUPS[key] : null;
}

/** The dock's one floating button (the live tuner's start / stop) is on Tune only. */
export function hasTunerButton(mode: WorkspaceMode): boolean {
  return mode === "tune";
}

/** The value a workspace starts on: its left segment. */
export function defaultContextSeat(key: string): string {
  return GROUPS[key].seats[0].id;
}

/** The stored segment for a workspace, or the left segment when nothing valid is stored. */
export function resolveContextSeat(key: string, stored: Record<string, string>): string {
  const workspace = WORKSPACES[key];
  const value = Object.prototype.hasOwnProperty.call(stored, key) ? stored[key] : undefined;
  return workspace && typeof value === "string" && workspace.values.indexOf(value) >= 0 ? value : defaultContextSeat(key);
}

/**
 * Reads the persisted map (a JSON string, or the parsed value). Unknown
 * workspace keys (including the ones older versions stored), values that are
 * not strings and values the workspace does not have are dropped, so a
 * hand-edited or older entry cannot break a view.
 */
export function sanitiseContextSeats(raw: unknown): Record<string, string> {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  const out: Record<string, string> = {};
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return out;
  const source = parsed as Record<string, unknown>;
  for (const key of CONTEXT_SEAT_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    const value = source[key];
    if (typeof value === "string" && WORKSPACES[key].values.indexOf(value) >= 0) out[key] = value;
  }
  return out;
}

export function serialiseContextSeats(seats: Record<string, string>): string {
  return JSON.stringify(sanitiseContextSeats(seats));
}

/** Parser for usePersistedSetting: undefined keeps the empty default. */
export function parseContextSeats(raw: string | null): Record<string, string> | undefined {
  return raw === null ? undefined : sanitiseContextSeats(raw);
}
