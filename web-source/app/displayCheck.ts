// On-device layout diagnostics for the Settings "Display check" section.
// Read-only: it measures what this WebView/browser reports so a phone that
// renders the layout wrongly can be compared with a desktop browser that does
// not. The Android BocalScreenshotTest collects the same fields.

export type DisplayCheckEntry = [label: string, value: string];

function safe(read: () => string): string {
  try {
    return read();
  } catch (error) {
    return `error: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function supports(condition: string): string {
  return safe(() => (typeof CSS !== "undefined" && typeof CSS.supports === "function" ? String(CSS.supports(condition)) : "CSS.supports missing"));
}

function media(query: string): string {
  return safe(() => (typeof window.matchMedia === "function" ? String(window.matchMedia(query).matches) : "matchMedia missing"));
}

function rect(selector: string): string {
  return safe(() => {
    const element = document.querySelector(selector);
    if (!element) return "not found";
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return `[${Math.round(box.left)}, ${Math.round(box.top)}, ${Math.round(box.width)} x ${Math.round(box.height)}] display=${style.display} position=${style.position}`;
  });
}

export function browserMajor(userAgent: string): string {
  const match = /(?:Chrome|Chromium)\/(\d+)/.exec(userAgent);
  const webView = /; wv\)/.test(userAgent) ? " (Android WebView)" : "";
  return match ? `${match[1]}${webView}` : "unknown";
}

export function collectDisplayCheck(): DisplayCheckEntry[] {
  const rootStyle = safe(() => getComputedStyle(document.documentElement).fontSize);
  const bodyStyle = safe(() => getComputedStyle(document.body).fontSize);
  const viewport = typeof window.visualViewport === "undefined" || window.visualViewport === null ? null : window.visualViewport;
  return [
    ["Chrome / WebView major", safe(() => browserMajor(navigator.userAgent))],
    ["User agent", safe(() => navigator.userAgent)],
    ["Window inner", safe(() => `${window.innerWidth} x ${window.innerHeight}`)],
    ["Visual viewport", safe(() => (viewport ? `${Math.round(viewport.width)} x ${Math.round(viewport.height)} scale ${viewport.scale}` : "not available"))],
    ["Device pixel ratio", safe(() => String(window.devicePixelRatio))],
    ["Screen", safe(() => `${window.screen.width} x ${window.screen.height}`)],
    ["Root client", safe(() => `${document.documentElement.clientWidth} x ${document.documentElement.clientHeight}`)],
    ["(max-width: 680px)", media("(max-width: 680px)")],
    ["(min-width: 681px)", media("(min-width: 681px)")],
    ["(orientation: landscape)", media("(orientation: landscape)")],
    ["(max-height: 520px)", media("(max-height: 520px)")],
    ["(pointer: coarse)", media("(pointer: coarse)")],
    ["(hover: none)", media("(hover: none)")],
    ["Root font-size", rootStyle],
    ["Body font-size", bodyStyle],
    ["Supports height: 1dvh", supports("height: 1dvh")],
    ["Supports color-mix", supports("color: color-mix(in srgb, red 50%, blue)")],
    ["Supports translate property", supports("translate: 1px 1px")],
    ["Supports @layer", safe(() => String("CSSLayerBlockRule" in window))],
    ["Supports :where()", supports("selector(:where(a))")],
    [".mobile-dock", rect(".mobile-dock")],
    [".mobile-nav", rect(".mobile-nav")],
    [".arc-inner", rect(".arc-inner")],
    ["Active nav button", rect('.mobile-nav button[aria-current="page"]')],
    [".onboarding-guide", rect(".onboarding-guide")],
    [".onboarding-gallery", rect(".onboarding-gallery")],
    ["App shell class", safe(() => document.querySelector(".app-shell")?.className ?? "not found")],
  ];
}

export function formatDisplayCheck(entries: DisplayCheckEntry[]): string {
  return entries.map(([label, value]) => `${label}: ${value}`).join("\n");
}
