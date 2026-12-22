package com.bocal.music

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.core.view.WindowCompat
import com.bocal.music.rhythm.BocalRhythmFeed
import com.bocal.music.ui.WebAppScreen

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        // Labels the two practice totals for rhythm-feed readers; runs off the main thread.
        BocalRhythmFeed.defineSignals(this)
        setContent {
            WebAppScreen()
        }
    }
}
