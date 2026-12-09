package com.bocal.music

import android.graphics.Bitmap
import android.os.Build
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.WebViewCompat
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.json.JSONObject
import org.json.JSONTokener
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Records what a real Android WebView draws, for layout bugs a desktop
 * browser does not reproduce. It never asserts on layout: every step that
 * could time out is recorded in the JSON instead of failing the run.
 *
 * Output (app-specific external storage, no permission needed):
 *   /sdcard/Android/data/com.bocal.music/files/screens/
 *     tune-onboarding-skipped.png / .json
 *     onboarding-shown.png / .json
 *
 * The JSON carries the same fields as Settings > Display check
 * (web-source/app/displayCheck.ts) plus device and WebView details.
 * Worst case (page never ready) is bounded to about a minute.
 */
@RunWith(AndroidJUnit4::class)
class BocalScreenshotTest {
    private val tag = "BocalScreenshotTest"

    @Test
    fun recordTuneAndOnboardingScreens() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        // Falls back to internal storage only if external storage is missing,
        // so the run still completes (the workflow then finds no files).
        val screensDir = (context.getExternalFilesDir("screens") ?: File(context.filesDir, "screens")).apply { mkdirs() }
        Log.i(tag, "Writing screens to ${screensDir.absolutePath}")

        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            val firstReady = awaitReady(scenario, timeoutSeconds = 15)
            evaluateOnce(scenario, "localStorage.setItem('bocal-onboarding-v2','complete'); true")
            scenario.recreate()
            val tuneReady = awaitReady(scenario)
            settle()
            record(scenario, screensDir, "tune-onboarding-skipped", tuneReady && firstReady)

            evaluateOnce(scenario, "localStorage.removeItem('bocal-onboarding-v2'); true")
            scenario.recreate()
            val onboardingReady = awaitReady(scenario)
            settle()
            record(scenario, screensDir, "onboarding-shown", onboardingReady)
        }
    }

    private fun settle() {
        // Let fonts, layout and the first animations finish before capturing.
        InstrumentationRegistry.getInstrumentation().waitForIdleSync()
        Thread.sleep(2_000)
    }

    private fun findWebView(view: View): WebView? {
        if (view is WebView) return view
        if (view is ViewGroup) for (i in 0 until view.childCount) {
            findWebView(view.getChildAt(i))?.let { return it }
        }
        return null
    }

    /** Same pattern as BocalReleaseSmokeTest: a dropped callback returns null. */
    private fun evaluateOnce(scenario: ActivityScenario<MainActivity>, script: String, callbackTimeoutSeconds: Long = 5): String? {
        var result: String? = null
        val latch = CountDownLatch(1)
        try {
            scenario.onActivity { activity ->
                val view = findWebView(activity.window.decorView)
                if (view == null) {
                    latch.countDown()
                } else {
                    view.evaluateJavascript(script) { value ->
                        result = value
                        latch.countDown()
                    }
                }
            }
        } catch (error: Throwable) {
            Log.w(tag, "evaluateJavascript failed", error)
            return null
        }
        if (!latch.await(callbackTimeoutSeconds, TimeUnit.SECONDS)) return null
        return result
    }

    /** Waits for the five nav buttons; returns false instead of failing. */
    private fun awaitReady(scenario: ActivityScenario<MainActivity>, timeoutSeconds: Long = 20): Boolean {
        val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(timeoutSeconds)
        do {
            if (evaluateOnce(scenario, "document.querySelectorAll('.mobile-nav button').length === 5") == "true") return true
            Thread.sleep(200)
        } while (System.nanoTime() < deadline)
        Log.w(tag, "Page did not report 5 .mobile-nav buttons within $timeoutSeconds s; recording anyway")
        return false
    }

    private fun record(scenario: ActivityScenario<MainActivity>, dir: File, name: String, ready: Boolean) {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val json = JSONObject()
        json.put("name", name)
        json.put("ready", ready)
        json.put("device", deviceInfo())

        val screenshot: Bitmap? = try {
            instrumentation.uiAutomation.takeScreenshot()
        } catch (error: Throwable) {
            Log.w(tag, "takeScreenshot failed", error)
            json.put("screenshotError", error.toString())
            null
        }
        if (screenshot != null) {
            val png = File(dir, "$name.png")
            try {
                FileOutputStream(png).use { screenshot.compress(Bitmap.CompressFormat.PNG, 100, it) }
                json.put("screenshot", png.name)
                json.put("screenshotSize", "${screenshot.width}x${screenshot.height}")
            } catch (error: Throwable) {
                Log.w(tag, "Could not write $png", error)
                json.put("screenshotError", error.toString())
            }
        } else if (!json.has("screenshotError")) {
            json.put("screenshotError", "takeScreenshot returned null")
        }

        val raw = evaluateOnce(scenario, DIAGNOSTICS_SCRIPT, callbackTimeoutSeconds = 10)
        json.put("diagnosticsRaw", raw ?: JSONObject.NULL)
        try {
            // evaluateJavascript returns the JSON encoding of the JS value; the
            // script returns a JSON string, so decode twice.
            val decoded = raw?.let { JSONTokener(it).nextValue() }
            if (decoded is String) json.put("diagnostics", JSONObject(decoded))
        } catch (error: Throwable) {
            json.put("diagnosticsError", error.toString())
        }

        try {
            File(dir, "$name.json").writeText(json.toString(2))
        } catch (error: Throwable) {
            Log.w(tag, "Could not write $name.json", error)
        }
        Log.i(tag, "Recorded $name: ${json.toString()}")
    }

    private fun deviceInfo(): JSONObject {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val metrics = context.resources.displayMetrics
        val configuration = context.resources.configuration
        val webView = try { WebViewCompat.getCurrentWebViewPackage(context) } catch (error: Throwable) { null }
        return JSONObject().apply {
            put("sdkInt", Build.VERSION.SDK_INT)
            put("release", Build.VERSION.RELEASE)
            put("manufacturer", Build.MANUFACTURER)
            put("model", Build.MODEL)
            put("webViewPackage", webView?.packageName ?: JSONObject.NULL)
            put("webViewVersion", webView?.versionName ?: JSONObject.NULL)
            put("webViewMeetsFloor", webViewMeetsFloor(webView?.versionName))
            put("displayPx", "${metrics.widthPixels}x${metrics.heightPixels}")
            put("density", metrics.density.toDouble())
            put("densityDpi", metrics.densityDpi)
            put("fontScale", configuration.fontScale.toDouble())
            put("screenDp", "${configuration.screenWidthDp}x${configuration.screenHeightDp}")
        }
    }

    private companion object {
        // Mirrors collectDisplayCheck() in web-source/app/displayCheck.ts.
        // Kept self-contained (no dependency on the page's own code) so it
        // still reports something if the app bundle failed to start.
        // No "$" in this string: Kotlin would treat it as a template.
        val DIAGNOSTICS_SCRIPT = """
            (function () {
              function safe(read) { try { return read(); } catch (e) { return 'error: ' + e; } }
              function mq(q) { return safe(function () { return window.matchMedia(q).matches; }); }
              function sup(c) { return safe(function () { return CSS.supports(c); }); }
              function rect(sel) {
                return safe(function () {
                  var el = document.querySelector(sel);
                  if (!el) return null;
                  var b = el.getBoundingClientRect();
                  var s = getComputedStyle(el);
                  return { left: Math.round(b.left), top: Math.round(b.top), width: Math.round(b.width), height: Math.round(b.height), display: s.display, position: s.position, transform: s.transform };
                });
              }
              var ua = navigator.userAgent;
              var major = /(?:Chrome|Chromium)\/(\d+)/.exec(ua);
              var vv = window.visualViewport;
              var shell = document.querySelector('.app-shell');
              return JSON.stringify({
                chromeMajor: major ? major[1] : null,
                userAgent: ua,
                inner: window.innerWidth + 'x' + window.innerHeight,
                visualViewport: vv ? { width: vv.width, height: vv.height, scale: vv.scale } : null,
                devicePixelRatio: window.devicePixelRatio,
                screen: screen.width + 'x' + screen.height,
                rootClient: document.documentElement.clientWidth + 'x' + document.documentElement.clientHeight,
                media: {
                  'max-width: 680px': mq('(max-width: 680px)'),
                  'min-width: 681px': mq('(min-width: 681px)'),
                  'orientation: landscape': mq('(orientation: landscape)'),
                  'max-height: 520px': mq('(max-height: 520px)'),
                  'pointer: coarse': mq('(pointer: coarse)'),
                  'hover: none': mq('(hover: none)')
                },
                rootFontSize: safe(function () { return getComputedStyle(document.documentElement).fontSize; }),
                bodyFontSize: safe(function () { return getComputedStyle(document.body).fontSize; }),
                supports: {
                  dvh: sup('height: 1dvh'),
                  colorMix: sup('color: color-mix(in srgb, red 50%, blue)'),
                  translateProperty: sup('translate: 1px 1px'),
                  layer: safe(function () { return 'CSSLayerBlockRule' in window; }),
                  where: sup('selector(:where(a))')
                },
                rects: {
                  mobileDock: rect('.mobile-dock'),
                  mobileNav: rect('.mobile-nav'),
                  arcInner: rect('.arc-inner'),
                  activeNavButton: rect('.mobile-nav button[aria-current="page"]'),
                  onboardingGuide: rect('.onboarding-guide'),
                  onboardingGallery: rect('.onboarding-gallery')
                },
                appShellClass: shell ? shell.className : null,
                onboardingKey: safe(function () { return localStorage.getItem('bocal-onboarding-v2'); }),
                href: location.href
              });
            })()
        """.trimIndent()
    }
}
