// The phone arc dock's numbers against the owner's prototype
// (docs/design/arc-dock-prototype.html), and the room they leave on the
// narrowest supported phone.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import * as G from "../app/arc-dock-geometry.ts";

const prototype = await readFile(new URL("../../docs/design/arc-dock-prototype.html", import.meta.url), "utf8");

test("the geometry is the prototype's", () => {
  const num = (re) => Number(prototype.match(re)?.[1]);
  assert.equal(G.CX, num(/const CX=(\d+)/));
  assert.equal(G.CY, num(/CY=(\d+);/));
  assert.equal(G.R_TAB, num(/R_TAB=(\d+)/));
  assert.equal(G.W_TAB, num(/W_TAB=(\d+)/));
  assert.equal(G.R_SEG, num(/R_SEG=(\d+)/));
  assert.equal(G.W_SEG, num(/W_SEG=(\d+)/));
  assert.equal(G.R_BTN, num(/R_BTN=(\d+)/));
  assert.equal(G.TAB_STEP, num(/TAB_STEP=([\d.]+)/));
  assert.equal(G.TAB_END, num(/TAB_END=([\d.]+)/));
  assert.equal(G.SEG_END, num(/SEG_END=([\d.]+)/));
  assert.equal(G.SEG_C, num(/SEG_C=([\d.]+)/));
  assert.equal(G.SEG_IND_HALF, num(/SEG_HALF=([\d.]+)/));
  assert.equal(G.TAB_IND_HALF, num(/TAB_HALF=([\d.]+)/));
  assert.equal(G.BTN_ANGLE, num(/BTN_A=([\d.]+)/));
  assert.equal(G.TAB_IND_W, num(/tabInd\.setAttribute\('stroke-width',(\d+)\)/));
  assert.equal(G.SEG_IND_W, num(/segInd\.setAttribute\('stroke-width',(\d+)\)/));
  assert.equal(G.LABEL_R, num(/LAB_R=([\d.]+)/));
  assert.equal(G.LABEL_SPAN, num(/LAB_SPAN=(\d+)/));
  assert.equal(G.LABEL_SIZE, num(/font-size="([\d.]+)" letter-spacing/));
  assert.equal(G.BTN_RADIUS, num(/<circle r="(\d+)"/));
  assert.equal(G.BACKDROP_R, num(/const r=(\d+);const \[x1,y1\]=P\(r,-20\)/));
  assert.equal(G.SPRING_K, num(/const k=(\d+)/));
  assert.equal(G.SPRING_ZETA, num(/Math\.sqrt\(k\)\*([\d.]+)/));
  assert.equal(G.tabAngle(0), -2 * G.TAB_STEP);
  assert.equal(G.tabAngle(4), 2 * G.TAB_STEP);
  assert.equal(G.arcPath(950, -10.4, 10.4), (() => {
    const P = (r, a) => [210 + r * Math.sin(a * Math.PI / 180), 1097 - r * Math.cos(a * Math.PI / 180)];
    const [x1, y1] = P(950, -10.4), [x2, y2] = P(950, 10.4);
    return `M${x1.toFixed(2)} ${y1.toFixed(2)}A950 950 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
  })());
});

test("polar coordinates round-trip", () => {
  for (const [r, a] of [[950, 0], [1014, -3.85], [1015, 9.8]]) {
    const [x, y] = G.polarPoint(r, a);
    const back = G.toPolar(x, y);
    assert.ok(Math.abs(back.r - r) < 1e-9 && Math.abs(back.a - a) < 1e-9, `${r}, ${a}`);
  }
});

test("the drawing stays at least 6 px inside a 360 px phone", () => {
  const px = 360 / G.DOCK_W;
  const [endX] = G.polarPoint(G.R_TAB, G.TAB_END);
  const barRight = endX + G.W_TAB / 2;
  assert.ok((G.DOCK_W - barRight) * px >= 6, `tab bar end ${((G.DOCK_W - barRight) * px).toFixed(2)} px from the edge`);
  const [btnX] = G.polarPoint(G.R_BTN, G.BTN_ANGLE);
  assert.ok((G.DOCK_W - btnX - G.BTN_HIT / 2) * px >= 6, "floating button hit area");
});

test("hit areas reach 44 px on a 360 px phone and do not overlap", () => {
  const px = 360 / G.DOCK_W;
  for (const [what, size] of [["tab width", G.TAB_HIT_W], ["tab height", G.TAB_HIT_H], ["segment width", G.SEG_HIT_W], ["segment height", G.SEG_HIT_H], ["button", G.BTN_HIT]]) {
    assert.ok(size * px >= 44, `${what}: ${(size * px).toFixed(1)} px`);
  }
  const degPerUnit = (r) => 180 / (Math.PI * r);
  // Neighbouring tabs.
  assert.ok(G.TAB_HIT_W * degPerUnit(G.R_TAB) <= G.TAB_STEP, "tabs side by side");
  // The two segments meet no further than the centre.
  assert.ok(G.SEG_C - (G.SEG_HIT_W / 2) * degPerUnit(G.R_SEG) >= 0, "segments do not overlap");
  // The segment level clears the tab bar, and the button clears both.
  assert.ok(G.R_SEG - G.SEG_HIT_H / 2 >= G.R_TAB + G.TAB_HIT_H / 2, "segments above the tab bar");
  assert.ok(G.R_BTN - G.BTN_HIT / 2 >= G.R_TAB + G.TAB_HIT_H / 2, "button above the tab bar");
  const segEnd = G.SEG_C + (G.SEG_HIT_W / 2) * degPerUnit(G.R_SEG);
  assert.ok(G.BTN_ANGLE - (G.BTN_HIT / 2) * degPerUnit(G.R_BTN) > segEnd, "button beside the segments");
});

test("the dock height covers everything drawn", () => {
  const top = (r, w) => G.CY - (r + w / 2);
  assert.ok(G.DOCK_BOTTOM - G.DOCK_HEIGHT.tabs <= top(G.R_TAB, G.W_TAB), "tab bar");
  assert.ok(G.DOCK_BOTTOM - G.DOCK_HEIGHT.tabs <= G.CY - G.BACKDROP_R * G.BACKDROP_SOLID, "the solid part of the page fade");
  const [, btnY] = G.polarPoint(G.R_BTN, G.BTN_ANGLE);
  assert.ok(G.DOCK_BOTTOM - G.DOCK_HEIGHT.button <= btnY - G.BTN_HIT / 2, "floating button");
  assert.ok(G.DOCK_BOTTOM - G.DOCK_HEIGHT.segments <= top(G.R_SEG, G.W_SEG), "second level");
  assert.ok(G.DOCK_HEIGHT.tabs < G.DOCK_HEIGHT.button && G.DOCK_HEIGHT.button < G.DOCK_HEIGHT.segments, "less height without a second level");
  assert.equal(G.dockShape(false, false), "tabs");
  assert.equal(G.dockShape(false, true), "button");
  assert.equal(G.dockShape(true, true), "segments");
  assert.equal(G.dockShape(true, false), "segments");
});

test("the CSS dock heights match the geometry", async () => {
  const css = await readFile(new URL("../app/styles/arc-dock.css", import.meta.url), "utf8");
  for (const [shape, units] of Object.entries(G.DOCK_HEIGHT)) {
    assert.match(css, new RegExp(`\\.app-shell\\.dock-${shape} \\{ padding-bottom: calc\\(100vw \\* ${units} / 420\\); \\}`), `${shape} page padding`);
  }
  assert.match(css, /\.mobile-dock\.arc-dock \{[^}]*height: calc\(100vw \* 114 \/ 420\)/);
  assert.match(css, /\.mobile-dock\.arc-dock\.is-button \{ height: calc\(100vw \* 140 \/ 420\); \}/);
  assert.match(css, /\.mobile-dock\.arc-dock\.is-segments \{ height: calc\(100vw \* 152 \/ 420\); \}/);
  assert.doesNotMatch(css, /\d(dvh|vh)\b/, "no viewport-height units: a WebView can lay out with a 0 px height");
});

test("the spring settles like the prototype's and reduced motion is honoured in the component", async () => {
  const s = { x: G.tabAngle(0), v: 0, t: G.tabAngle(4), drag: false };
  let steps = 0;
  let peak = 0;
  while (!G.springSettled(s) && steps < 600) { G.stepSpring(s, 1 / 60); peak = Math.max(peak, G.stretchFor(s.v, G.TAB_STRETCH_MAX)); steps++; }
  assert.ok(steps < 120, `settles within two seconds (${steps} frames)`);
  assert.ok(peak > 0.5 && peak <= G.TAB_STRETCH_MAX, `stretches with speed (${peak.toFixed(2)} deg)`);
  const dock = await readFile(new URL("../app/ArcDock.tsx", import.meta.url), "utf8");
  assert.match(dock, /prefers-reduced-motion: reduce/);
});
