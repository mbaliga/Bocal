// Geometry of the phone portrait arc dock, taken from the owner's prototype
// (docs/design/arc-dock-prototype.html). Everything is in dock units: an SVG
// viewBox 420 wide whose bottom edge (y = 210) is the bottom of the screen.
// The dock is scaled to the viewport width, so a 412 px phone gets the
// prototype's proportions.
//
// Pure on purpose (no React, no DOM) so a node test can check the numbers.

export const DOCK_W = 420;
export const DOCK_BOTTOM = 210;

/** Ring centre, about 887 units below the screen bottom. Both levels are concentric arcs around it. */
export const CX = 210;
export const CY = 1097;

// Level 1: the tab bar.
export const R_TAB = 950;
export const W_TAB = 61;
export const TAB_END = 10.4;
export const TAB_STEP = 4.6;
export const TAB_IND_W = 50;
export const TAB_IND_HALF = 1.15;

// Level 2: the segmented control.
export const R_SEG = 1014;
export const W_SEG = 46;
export const SEG_END = 6.15;
export const SEG_C = 3.85;
export const SEG_IND_W = 38;
export const SEG_IND_HALF = 2.4;
export const LABEL_R = 1013.5;
export const LABEL_SPAN = 20;
export const LABEL_SIZE = 17.4;

// The floating button: a circle on the outer ring at the right end.
export const R_BTN = 1015;
export const BTN_RADIUS = 23;
export const BTN_ANGLE = 9.8;

/** The page-coloured fade behind the dock: a disc of this radius (path) filled with a gradient. */
export const BACKDROP_R = 1060;
/** Gradient stops of the fade, as fractions of BACKDROP_R: solid to the first, clear from the second. */
export const BACKDROP_SOLID = 0.936;
export const BACKDROP_CLEAR = 0.944;

/** Indicator spring: stiffness and damping ratio, and how speed stretches the indicator. */
export const SPRING_K = 420;
export const SPRING_ZETA = 0.82;
export const STRETCH_PER_SPEED = 0.012;
export const TAB_STRETCH_MAX = 1.4;
export const SEG_STRETCH_MAX = 1.2;

// Real buttons laid over the drawing. They follow the drawing, with hit areas
// of at least 44 CSS px on a 360 px phone (1 unit = 360 / 420 px there).
export const TAB_HIT_W = 72;
export const TAB_HIT_H = W_TAB;
export const SEG_HIT_W = 127;
export const SEG_HIT_H = 52;
export const BTN_HIT = 52;

/**
 * How much of the 210-unit stage the dock occupies, measured from the screen
 * bottom: the tab bar alone (with the page-coloured fade just above it), the
 * tab bar plus the floating button, or both levels.
 */
export const DOCK_HEIGHT = { tabs: 114, button: 140, segments: 152 } as const;
export type DockShape = keyof typeof DOCK_HEIGHT;

export function dockShape(hasSegments: boolean, hasButton: boolean): DockShape {
  if (hasSegments) return "segments";
  return hasButton ? "button" : "tabs";
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** A point on a ring of radius r at angle a degrees (0 = straight up, positive = right). */
export function polarPoint(r: number, a: number): [number, number] {
  return [CX + r * Math.sin(rad(a)), CY - r * Math.cos(rad(a))];
}

/** Angle and radius of a dock point, the inverse of polarPoint. */
export function toPolar(x: number, y: number): { r: number; a: number } {
  const dx = x - CX;
  const dy = CY - y;
  return { r: Math.hypot(dx, dy), a: (Math.atan2(dx, dy) * 180) / Math.PI };
}

/** SVG path of an arc on a ring, clockwise from a1 to a2 degrees. */
export function arcPath(r: number, a1: number, a2: number): string {
  const [x1, y1] = polarPoint(r, a1);
  const [x2, y2] = polarPoint(r, a2);
  return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/** The page fade's outline: everything below a ring of radius BACKDROP_R. */
export function backdropPath(): string {
  const [x1, y1] = polarPoint(BACKDROP_R, -20);
  const [x2, y2] = polarPoint(BACKDROP_R, 20);
  return `M-10 230L${x1.toFixed(2)} ${y1.toFixed(2)}A${BACKDROP_R} ${BACKDROP_R} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}L430 230Z`;
}

export const tabAngle = (index: number) => (index - 2) * TAB_STEP;
export const segAngle = (index: number) => (index === 0 ? -SEG_C : SEG_C);

/** Where along the label arc a label centred at angle a starts (textPath startOffset). */
export function labelOffset(a: number): number {
  return rad(a + LABEL_SPAN) * LABEL_R;
}

export type Spring = { x: number; v: number; t: number; drag: boolean };

/** One step of the indicator spring (semi-implicit Euler, as in the prototype). */
export function stepSpring(s: Spring, dt: number): void {
  if (s.drag) {
    s.v = 0;
    return;
  }
  const c = 2 * Math.sqrt(SPRING_K) * SPRING_ZETA;
  const a = -SPRING_K * (s.x - s.t) - c * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
}

export function springSettled(s: Spring): boolean {
  return !s.drag && Math.abs(s.x - s.t) < 0.002 && Math.abs(s.v) < 0.02;
}

/** How far (degrees, each side) the indicator stretches at angular speed v. */
export function stretchFor(v: number, max: number): number {
  return Math.min(Math.abs(v) * STRETCH_PER_SPEED, max);
}

/**
 * A box centred on a dock point, as percentages of a dock `height` units tall
 * (left/bottom/width/height), for absolutely placed real buttons.
 */
export function boxAt(x: number, y: number, w: number, h: number, height: number) {
  const pct = (value: number) => `${+(value * 100).toFixed(4)}%`;
  return {
    left: pct((x - w / 2) / DOCK_W),
    bottom: pct((DOCK_BOTTOM - y - h / 2) / height),
    width: pct(w / DOCK_W),
    height: pct(h / height),
  };
}
