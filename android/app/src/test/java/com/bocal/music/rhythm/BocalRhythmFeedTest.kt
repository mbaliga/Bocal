package com.bocal.music.rhythm

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Plain JVM test for the input check on practice sessions sent over the bridge. */
class BocalRhythmFeedTest {
    private val now = 1_767_261_600_000L // 2026-01-01T10:00:00Z
    private val minute = 60_000L
    private val hour = 60 * minute

    @Test
    fun aFinishedSessionPasses() {
        assertTrue(BocalRhythmFeed.isValidSession(now - 25 * minute, now, now))
    }

    @Test
    fun aZeroLengthSessionPasses() {
        assertTrue(BocalRhythmFeed.isValidSession(now - minute, now - minute, now))
    }

    @Test
    fun endBeforeStartFails() {
        assertFalse(BocalRhythmFeed.isValidSession(now, now - minute, now))
    }

    @Test
    fun exactlySixHoursPassesAndLongerFails() {
        assertTrue(BocalRhythmFeed.isValidSession(now - 6 * hour, now, now))
        assertFalse(BocalRhythmFeed.isValidSession(now - 6 * hour - 1, now, now))
    }

    @Test
    fun anEndInTheFutureFails() {
        assertTrue(BocalRhythmFeed.isValidSession(now - minute, now + BocalRhythmFeed.FUTURE_TOLERANCE_MS, now))
        assertFalse(BocalRhythmFeed.isValidSession(now - minute, now + minute, now))
    }

    @Test
    fun aMissingStartFails() {
        assertFalse(BocalRhythmFeed.isValidSession(0L, minute, now))
        assertFalse(BocalRhythmFeed.isValidSession(-minute, 0L, now))
    }
}
