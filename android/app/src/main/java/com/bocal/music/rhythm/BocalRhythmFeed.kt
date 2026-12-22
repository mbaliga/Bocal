package com.bocal.music.rhythm

import android.content.Context
import android.util.Log
import com.asystemofcells.rhythmfeed.RhythmFeedStore
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Bocal's side of rhythm-feed/1: totals of the person's own practice, kept on the phone and
 * served only to an app the person grants READ_RHYTHM_FEED (for example Ebbflow).
 *
 * Only two numbers are written: minutes practised per clock hour and a count of practice
 * sessions per clock hour. No instrument, piece, note, label, recording or score is recorded.
 */
object BocalRhythmFeed {
    const val KEY_PRACTICE_MINUTES = "bocal.practice.minutes"
    const val KEY_SESSIONS = "bocal.sessions"

    /** A single practice session longer than this is treated as bad input, not practice. */
    const val MAX_SPAN_MS = 6L * 60 * 60 * 1000

    /** Slack for a page clock read a moment before the native one. */
    const val FUTURE_TOLERANCE_MS = 5_000L

    private const val TAG = "BocalRhythmFeed"

    // One writer thread: keeps SQLite off the main thread and off the WebView bridge thread.
    private val writer: ExecutorService = Executors.newSingleThreadExecutor { r ->
        Thread(r, "bocal-rhythm-feed").apply { isDaemon = true }
    }

    /** True when [startMs]..[endMs] is a plausible finished practice session at [nowMs]. */
    @JvmStatic
    fun isValidSession(startMs: Long, endMs: Long, nowMs: Long): Boolean =
        startMs > 0 &&
            endMs >= startMs &&
            endMs - startMs <= MAX_SPAN_MS &&
            endMs <= nowMs + FUTURE_TOLERANCE_MS

    /** Describes both signals for readers. Safe to call on every start. */
    fun defineSignals(context: Context) {
        val app = context.applicationContext
        writer.execute {
            try {
                val feed = RhythmFeedStore.get(app)
                feed.defineSignal(KEY_PRACTICE_MINUTES, "Practice", "min", "practice", "sum")
                feed.defineSignal(KEY_SESSIONS, "Practice sessions", "count", "practice", "sum")
            } catch (e: Exception) {
                Log.w(TAG, "Could not define rhythm-feed signals", e)
            }
        }
    }

    /** Records one finished practice session. Returns false (and writes nothing) for bad input. */
    fun recordPracticeSession(context: Context, startMs: Long, endMs: Long, nowMs: Long = System.currentTimeMillis()): Boolean {
        if (!isValidSession(startMs, endMs, nowMs)) return false
        val app = context.applicationContext
        writer.execute {
            try {
                val feed = RhythmFeedStore.get(app)
                feed.addToHour(KEY_SESSIONS, startMs, 1.0, "count")
                feed.addMinutesAcrossHours(KEY_PRACTICE_MINUTES, startMs, endMs)
            } catch (e: Exception) {
                Log.w(TAG, "Could not record a practice session in the rhythm feed", e)
            }
        }
        return true
    }
}
