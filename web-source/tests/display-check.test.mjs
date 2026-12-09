import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { browserMajor, formatDisplayCheck } from "../app/displayCheck.ts";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Settings has a collapsed, copyable Display check section", async () => {
  const center = await read("../app/DownloadCenter.tsx");
  assert.match(center, /<DisplayCheck \/>/);
  assert.match(center, /<details className="display-check"/);
  assert.doesNotMatch(center, /<details className="display-check"[^>]*\bopen\b/, "the section starts collapsed");
  assert.match(center, /<summary>[\s\S]*Display check<\/summary>/);
  assert.match(center, /navigator\.clipboard\?\.writeText/);
  assert.match(center, /selectNodeContents/, "falls back to selecting the text");
  assert.match(center, />Copy<\/button>/);

  const css = await read("../app/globals.css");
  for (const rule of css.match(/\.display-check[^{]*\{[^}]*\}/g) ?? []) {
    for (const [, size] of rule.matchAll(/font(?:-size)?:\s*(?:[a-z-]+\s+)?(\d+(?:\.\d+)?)px/g)) {
      assert.ok(Number(size) >= 11, `Display check text is at least 11px (${rule})`);
    }
  }
  assert.match(css, /\.display-check > summary \{[^}]*min-height: 44px/);
});

test("Display check collects every field the Android screenshot test records", async () => {
  const source = await read("../app/displayCheck.ts");
  for (const needle of [
    "navigator.userAgent", "innerWidth", "visualViewport", "devicePixelRatio", "screen.width",
    "clientWidth", "(max-width: 680px)", "(min-width: 681px)", "(orientation: landscape)",
    "(max-height: 520px)", "(pointer: coarse)", "(hover: none)", "height: 1dvh", "color-mix",
    "translate: 1px 1px", "CSSLayerBlockRule", ":where(a)", ".mobile-dock", ".mobile-nav", ".arc-inner",
    '.mobile-nav button[aria-current="page"]', ".app-shell",
  ]) {
    assert.ok(source.includes(needle), `displayCheck.ts measures ${needle}`);
  }

  const kotlin = await read("../../android/app/src/androidTest/java/com/bocal/music/BocalScreenshotTest.kt");
  const script = /val DIAGNOSTICS_SCRIPT = """([\s\S]*?)"""/.exec(kotlin)?.[1];
  assert.ok(script, "BocalScreenshotTest embeds its diagnostics script");
  assert.doesNotMatch(script, /\$/, "no Kotlin string templates inside the script");
  assert.doesNotThrow(() => new Function(`return ${script}`), "the embedded script is valid JavaScript");
  for (const needle of ["(max-width: 680px)", "(max-height: 520px)", "height: 1dvh", "CSSLayerBlockRule", ".arc-inner", ".mobile-dock", "aria-current", ".app-shell"]) {
    assert.ok(script.includes(needle), `the Android diagnostics also measure ${needle}`);
  }
});

test("browserMajor reads Chrome and Android WebView user agents", () => {
  assert.equal(
    browserMajor("Mozilla/5.0 (Linux; Android 14; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.200 Mobile Safari/537.36"),
    "131 (Android WebView)",
  );
  assert.equal(browserMajor("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.0.0 Safari/537.36"), "158");
  assert.equal(browserMajor("Mozilla/5.0 (Macintosh) Gecko/20100101 Firefox/140.0"), "unknown");
  assert.equal(formatDisplayCheck([["A", "1"], ["B", "2"]]), "A: 1\nB: 2");
});
