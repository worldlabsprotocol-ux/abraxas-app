package com.abraxas.seeker

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.abraxas.seeker.ui.SeekerApp
import com.solana.mobilewalletadapter.clientlib.ActivityResultSender

/**
 * Native Seeker track entrypoint.
 *
 * - MWA connect / signMessages for digest acknowledgment
 * - HTTPS assess API (CoinGecko + Solana evidence stay server-side)
 * - Never embeds CoinGecko credentials
 */
class MainActivity : ComponentActivity() {
    private lateinit var activityResultSender: ActivityResultSender

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        activityResultSender = ActivityResultSender(this)
        setContent {
            SeekerApp(sender = activityResultSender)
        }
    }
}
