"use client";
// The phone dock. In portrait (<= 680 px wide) it is the owner's two-level arc
// dock (docs/design/arc-dock-prototype.html): an arched tab bar, an arched
// two-segment switch above it where the screen has two real modes, and the
// live tuner's start / stop as the one floating button on Tune. The drawing
// is one SVG; real buttons sit over it for touch, keyboard and screen readers.
//
// Phone landscape keeps the earlier single arc (the .arc-shape SVG and the
// percentage seats below), turned onto the screen edge by compact-layout.css;
// wider screens show the same buttons as a side bar. arc-dock.css switches
// between the two.

import { AudioLines, Mic, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import {
  BTN_ANGLE,
  BTN_HIT,
  BTN_RADIUS,
  BACKDROP_CLEAR,
  BACKDROP_R,
  BACKDROP_SOLID,
  CX,
  CY,
  DOCK_BOTTOM,
  DOCK_HEIGHT,
  DOCK_W,
  LABEL_R,
  LABEL_SIZE,
  LABEL_SPAN,
  R_BTN,
  R_SEG,
  R_TAB,
  SEG_C,
  SEG_END,
  SEG_HIT_H,
  SEG_HIT_W,
  SEG_IND_HALF,
  SEG_IND_W,
  SEG_STRETCH_MAX,
  TAB_END,
  TAB_HIT_H,
  TAB_HIT_W,
  TAB_IND_HALF,
  TAB_IND_W,
  TAB_STEP,
  TAB_STRETCH_MAX,
  W_SEG,
  W_TAB,
  arcPath,
  backdropPath,
  boxAt,
  dockShape,
  labelOffset,
  polarPoint,
  segAngle,
  springSettled,
  stepSpring,
  stretchFor,
  tabAngle,
  toPolar,
  type Spring,
} from "./arc-dock-geometry";
import type { SeatGroup } from "./context-seats";

export type DockTab = { id: string; label: string; icon: LucideIcon };

// Phone landscape: the earlier single 4:1 arc (viewBox 400x100) and its seats.
const ARC_PATH = "M34 62 Q200 27 366 62";
const ARC_SEATS = [
  { left: "16.8%", top: "55.7%" },
  { left: "33.4%", top: "47.3%" },
  { left: "50.0%", top: "44.5%" },
  { left: "66.6%", top: "47.3%" },
  { left: "83.2%", top: "55.7%" },
];
const ARC_TILTS = ["-9.57deg", "-4.82deg", "0deg", "4.82deg", "9.57deg"];

const TAB_BAND = arcPath(R_TAB, -TAB_END, TAB_END);
const SEG_BAND = arcPath(R_SEG, -SEG_END, SEG_END);
const LABEL_ARC = arcPath(LABEL_R, -LABEL_SPAN, LABEL_SPAN);
const BACKDROP = backdropPath();
const DRAG_THRESHOLD = 0.3;

function reducedMotion() {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Drag = { kind: "tab" | "seg"; pointerId: number; startA: number; moved: boolean };

/**
 * Runs the indicator springs (k 420, damping ratio .82, as in the prototype)
 * until both settle, painting each frame. Under prefers-reduced-motion a new
 * target is jumped to instead.
 */
function createAnimator(tabStart: number, segStart: number) {
  const tab: Spring = { x: tabStart, v: 0, t: tabStart, drag: false };
  const seg: Spring = { x: segStart, v: 0, t: segStart, drag: false };
  const springs = [tab, seg];
  let paint = () => undefined as void;
  let frame = 0;
  let last = 0;
  const loop = (time: number) => {
    const dt = Math.min((time - last) / 1000, 1 / 30);
    last = time;
    for (const s of springs) stepSpring(s, dt);
    if (springs.every(springSettled)) {
      for (const s of springs) { s.x = s.t; s.v = 0; }
      paint();
      frame = 0;
      return;
    }
    paint();
    frame = window.requestAnimationFrame(loop);
  };
  const spring = (kind: "tab" | "seg") => (kind === "tab" ? tab : seg);
  return {
    tab,
    seg,
    setPaint(next: () => void) { paint = next; },
    /** New targets; `jumpSeg` places a second level that has just appeared straight on its segment. */
    aim(tabTarget: number, segTarget: number, jumpSeg: boolean) {
      tab.t = tabTarget;
      seg.t = segTarget;
      if (jumpSeg) { seg.x = segTarget; seg.v = 0; }
    },
    /** A finger holds the indicator at angle a (clamped to lo..hi). */
    hold(kind: "tab" | "seg", a: number, lo: number, hi: number) {
      const s = spring(kind);
      s.drag = true;
      s.v = 0;
      s.x = Math.max(lo, Math.min(hi, a));
      paint();
    },
    /** The finger lifts; returns where the indicator was let go. */
    release(kind: "tab" | "seg") {
      const s = spring(kind);
      s.drag = false;
      return s.x;
    },
    kick() {
      if (reducedMotion()) {
        for (const s of springs) if (!s.drag) { s.x = s.t; s.v = 0; }
        paint();
        return;
      }
      if (frame) return;
      last = performance.now();
      frame = window.requestAnimationFrame(loop);
    },
    stop() {
      window.cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}

export function ArcDock({
  tabs,
  activeIndex,
  onSelectTab,
  segments,
  segmentKey,
  segmentValue,
  onSelectSegment,
  tuner,
}: {
  tabs: DockTab[];
  activeIndex: number;
  onSelectTab: (index: number) => void;
  /** The second level, or null for the tab bar alone. */
  segments: SeatGroup | null;
  /** Identifies the second level on display (a new one starts without sliding). */
  segmentKey: string | null;
  segmentValue: string | null;
  onSelectSegment: (id: string) => void;
  /** The floating button: the live tuner's start / stop, or null. */
  tuner: { listening: boolean; onToggle: () => void } | null;
}) {
  const shape = dockShape(Boolean(segments), Boolean(tuner));
  const height = DOCK_HEIGHT[shape];
  const segIndex = segments ? Math.max(0, segments.seats.findIndex((seat) => seat.id === segmentValue)) : 0;

  const svgRef = useRef<SVGSVGElement>(null);
  const tabIndRef = useRef<SVGPathElement>(null);
  const segIndRef = useRef<SVGPathElement>(null);
  const iconRefs = useRef<(SVGGElement | null)[]>([]);
  const labelRefs = useRef<(SVGTextPathElement | null)[]>([]);
  // The frame loop and its springs live in a plain object made once; they
  // change every frame, which React does not need to know about.
  const [animator] = useState(() => createAnimator(tabAngle(activeIndex), segAngle(segIndex)));
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);
  const shownSegKey = useRef<string | null>(segmentKey);

  // Writes the moving parts straight to the SVG.
  const paint = useCallback(() => {
    const { tab, seg } = animator;
    const st = stretchFor(tab.v, TAB_STRETCH_MAX);
    tabIndRef.current?.setAttribute("d", arcPath(R_TAB, tab.x - TAB_IND_HALF - st, tab.x + TAB_IND_HALF + st));
    iconRefs.current.forEach((g, i) => g?.setAttribute("data-on", Math.abs(tabAngle(i) - tab.x) < TAB_STEP * 0.5 ? "1" : "0"));
    const ss = stretchFor(seg.v, SEG_STRETCH_MAX);
    segIndRef.current?.setAttribute("d", arcPath(R_SEG, seg.x - SEG_IND_HALF - ss, seg.x + SEG_IND_HALF + ss));
    const left = seg.x < 0;
    labelRefs.current.forEach((label, i) => label?.setAttribute("data-on", (i === 0) === left ? "1" : "0"));
  }, [animator]);

  useLayoutEffect(() => { animator.setPaint(paint); }, [animator, paint]);
  useEffect(() => animator.stop, [animator]);

  // New targets: the active tab, the active segment. A second level that has
  // just appeared (another workspace or instrument) starts on its segment.
  useLayoutEffect(() => {
    const fresh = shownSegKey.current !== segmentKey;
    shownSegKey.current = segmentKey;
    animator.aim(tabAngle(activeIndex), segAngle(segIndex), fresh);
    animator.kick();
  }, [activeIndex, segIndex, segmentKey, animator]);

  // Every commit can mount fresh SVG nodes (the second level comes and goes),
  // so paint them before the browser does.
  useLayoutEffect(() => { paint(); });

  // Dragging along either arc, as in the prototype: the indicator follows the
  // finger and the nearest tab or segment is chosen on release. A plain tap
  // is left to the button's own click.
  const pointerAngle = (event: ReactPointerEvent) => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    const local = point.matrixTransform(matrix.inverse());
    return toPolar(local.x, local.y).a;
  };
  const portrait = () => {
    const box = svgRef.current?.getBoundingClientRect();
    return Boolean(box && box.width > 0 && box.height > 0);
  };
  const follow = (kind: "tab" | "seg", a: number) => {
    if (kind === "tab") animator.hold("tab", a, tabAngle(0), tabAngle(tabs.length - 1));
    else animator.hold("seg", a, -SEG_C, SEG_C);
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !portrait()) return;
    const target = event.target as Element;
    const kind = target.closest(".mobile-nav button") ? "tab" : target.closest(".arc-seg button") ? "seg" : null;
    if (!kind) return;
    const a = pointerAngle(event);
    if (a === null) return;
    drag.current = { kind, pointerId: event.pointerId, startA: a, moved: false };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const a = pointerAngle(event);
    if (a === null) return;
    if (!current.moved) {
      if (Math.abs(a - current.startA) <= DRAG_THRESHOLD) return;
      current.moved = true;
      try { (event.target as Element).setPointerCapture?.(event.pointerId); } catch { /* The drag still follows while the finger stays on the dock. */ }
    }
    follow(current.kind, a);
  };
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    if (!current.moved) return;
    swallowClick.current = commit;
    const x = animator.release(current.kind);
    if (current.kind === "tab") {
      const index = Math.max(0, Math.min(tabs.length - 1, Math.round(x / TAB_STEP) + 2));
      if (commit && index !== activeIndex) onSelectTab(index);
    } else {
      const index = x < 0 ? 0 : 1;
      if (commit && segments && index !== segIndex) onSelectSegment(segments.seats[index].id);
    }
    animator.kick();
    // The click that follows a drag lands on whichever button the drag began on.
    window.setTimeout(() => { swallowClick.current = false; }, 0);
  };
  const onClickCapture = (event: React.MouseEvent) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  const view = `0 ${DOCK_BOTTOM - height} ${DOCK_W} ${height}`;
  const [fabX, fabY] = polarPoint(R_BTN, BTN_ANGLE);
  const FabIcon = tuner?.listening ? AudioLines : Mic;

  return (
    <div
      className={`mobile-dock arc-dock is-${shape}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => endDrag(event, true)}
      onPointerCancel={(event) => endDrag(event, false)}
      onClickCapture={onClickCapture}
    >
      <svg ref={svgRef} className="arc-dock-art" viewBox={view} preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <defs>
          <filter id="arc-dock-shadow" filterUnits="userSpaceOnUse" x="-20" y="0" width="460" height="230">
            <feDropShadow className="arc-dock-shadow" dx="0" dy="3" stdDeviation="4.5" />
          </filter>
          <filter id="arc-dock-button-shadow" x="-60%" y="-60%" width="220%" height="220%">
            <feDropShadow className="arc-dock-shadow" dx="0" dy="2.5" stdDeviation="4" />
          </filter>
          <radialGradient id="arc-dock-fade" gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={BACKDROP_R}>
            <stop className="arc-dock-fade-stop" offset={BACKDROP_SOLID} />
            <stop className="arc-dock-fade-stop" offset={BACKDROP_CLEAR} stopOpacity="0" />
          </radialGradient>
          <path id="arc-dock-label-arc" d={LABEL_ARC} />
        </defs>
        <path className="arc-backdrop" d={BACKDROP} fill="url(#arc-dock-fade)" />
        <path className="arc-tab-band" d={TAB_BAND} fill="none" strokeWidth={W_TAB} strokeLinecap="round" filter="url(#arc-dock-shadow)" />
        <path ref={tabIndRef} className="arc-tab-indicator" fill="none" strokeWidth={TAB_IND_W} strokeLinecap="round" />
        <g>
          {tabs.map((tab, i) => {
            const a = tabAngle(i);
            const [x, y] = polarPoint(R_TAB, a);
            const Icon = tab.icon;
            return (
              <g key={tab.id} ref={(el) => { iconRefs.current[i] = el; }} className="arc-tab-icon" transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${a.toFixed(2)})`}>
                <Icon x={-11.25} y={-11.25} size={22.5} strokeWidth={1.9} />
              </g>
            );
          })}
        </g>
        {segments && (
          <>
            <path className="arc-seg-band" d={SEG_BAND} fill="none" strokeWidth={W_SEG} strokeLinecap="round" filter="url(#arc-dock-shadow)" />
            <path ref={segIndRef} className="arc-seg-indicator" fill="none" strokeWidth={SEG_IND_W} strokeLinecap="round" />
            {segments.seats.map((seat, i) => (
              <text key={`${segmentKey}:${seat.id}`} className="arc-seg-label" fontSize={LABEL_SIZE} letterSpacing=".15">
                <textPath ref={(el) => { labelRefs.current[i] = el; }} href="#arc-dock-label-arc" startOffset={labelOffset(segAngle(i)).toFixed(2)} textAnchor="middle" dominantBaseline="central">{seat.label}</textPath>
              </text>
            ))}
          </>
        )}
        {tuner && (
          <g className={`arc-fab-art${tuner.listening ? " is-live" : ""}`} transform={`translate(${fabX.toFixed(2)} ${fabY.toFixed(2)}) rotate(${BTN_ANGLE})`}>
            <circle r={BTN_RADIUS} filter="url(#arc-dock-button-shadow)" />
            <FabIcon x={-10} y={-10} size={20} strokeWidth={2.25} />
          </g>
        )}
      </svg>

      <nav className="mobile-nav is-arc" aria-label="Primary navigation">
        {/* .arc-inner is the box the seats position against. In landscape it
            is the 4:1 arc box (height:0/padding-bottom:25%, not the
            aspect-ratio property, which collapsed on some Android WebViews);
            in portrait it covers the arc dock. */}
        <div className="arc-inner">
          <svg className="arc-shape" viewBox="0 0 400 100" aria-hidden="true" focusable="false">
            <defs>
              <linearGradient id="arcFill" x1="0" y1="8" x2="0" y2="94" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#282d37" />
                <stop offset="0.55" stopColor="#1f2129" />
                <stop offset="1" stopColor="#171922" />
              </linearGradient>
              <linearGradient id="arcSheen" x1="0" y1="10" x2="0" y2="92" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="rgba(255,255,255,0.12)" />
                <stop offset="0.4" stopColor="rgba(255,255,255,0.02)" />
                <stop offset="1" stopColor="rgba(255,255,255,0)" />
              </linearGradient>
              <linearGradient id="arcRim" x1="0" y1="10" x2="0" y2="94" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="rgba(255,255,255,0)" />
                <stop offset="0.8" stopColor="rgba(255,255,255,0)" />
                <stop offset="1" stopColor="rgba(255,255,255,0.07)" />
              </linearGradient>
            </defs>
            <path d={ARC_PATH} fill="none" stroke="#0c0e13" strokeWidth="61" strokeLinecap="round" />
            <path d={ARC_PATH} fill="none" stroke="url(#arcFill)" strokeWidth="58" strokeLinecap="round" />
            <path d={ARC_PATH} fill="none" stroke="url(#arcSheen)" strokeWidth="56" strokeLinecap="round" />
            <path d={ARC_PATH} fill="none" stroke="url(#arcRim)" strokeWidth="58" strokeLinecap="round" />
          </svg>
          {tabs.map((tab, index) => {
            const Icon = tab.icon;
            const active = index === activeIndex;
            const a = tabAngle(index);
            const [x, y] = polarPoint(R_TAB, a);
            const box = boxAt(x, y, TAB_HIT_W, TAB_HIT_H, height);
            return (
              <button
                key={tab.id}
                type="button"
                className={active ? "is-active" : ""}
                aria-current={active ? "page" : undefined}
                aria-label={tab.label}
                aria-keyshortcuts={String(index + 1)}
                style={{
                  "--seat-left": ARC_SEATS[index].left, "--seat-top": ARC_SEATS[index].top, "--tilt": ARC_TILTS[index],
                  "--arc-left": box.left, "--arc-bottom": box.bottom, "--arc-width": box.width, "--arc-height": box.height, "--arc-turn": `${a}deg`,
                } as CSSProperties}
                onClick={() => onSelectTab(index)}
              >
                {/* Phone portrait draws the icons in the SVG and hides this
                    content (icons only, by the owner's decision). Phone
                    landscape names only the active tab; the tablet side dock
                    names every tab (dock-clarity.css). */}
                <Icon size={19} /><span className={active ? undefined : "arc-label"} aria-hidden="true">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {segments && (
        <div className="arc-seg" role="group" aria-label={segments.name}>
          {segments.seats.map((seat, i) => {
            const a = segAngle(i);
            const [x, y] = polarPoint(R_SEG, a);
            const box = boxAt(x, y, SEG_HIT_W, SEG_HIT_H, height);
            const pressed = i === segIndex;
            return (
              <button
                key={`${segmentKey}:${seat.id}`}
                type="button"
                aria-pressed={pressed}
                aria-label={seat.label}
                title={seat.title}
                style={{ left: box.left, bottom: box.bottom, width: box.width, height: box.height, transform: `rotate(${a}deg)` }}
                onClick={() => onSelectSegment(seat.id)}
              />
            );
          })}
        </div>
      )}

      {tuner && (() => {
        const box = boxAt(fabX, fabY, BTN_HIT, BTN_HIT, height);
        return (
          <button
            type="button"
            className={`arc-fab${tuner.listening ? " is-live" : ""}`}
            aria-label={tuner.listening ? "Stop listening" : "Start live tuner"}
            style={{ left: box.left, bottom: box.bottom, width: box.width, height: box.height }}
            onClick={tuner.onToggle}
          />
        );
      })()}
    </div>
  );
}
