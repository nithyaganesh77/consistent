package com.duo.risetogether

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // Register custom native Kotlin plugins before Bridge initialization
        registerPlugin(DistractionMonitorPlugin::class.java)
        registerPlugin(SecureKeystorePlugin::class.java)
        registerPlugin(PlayBillingPlugin::class.java)
        super.onCreate(savedInstanceState)
        createNotificationChannels()
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return

        val channels = listOf(
            NotificationChannel(
                "duo_habits",
                "Daily Habit Reminders",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Personal habit and routine reminders scheduled by you."
            },
            NotificationChannel(
                "duo_wakeup",
                "Morning Wake-Up & Motivation",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Morning check-in nudges and daily motivation prompts."
            },
            NotificationChannel(
                "duo_focus",
                "Focus Sessions & Break Timers",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Focus timer completion alerts and gentle distraction nudges."
            },
            NotificationChannel(
                "duo_ai_coach",
                "AI Discipline Coach & Insights",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Daily behavioral summaries and adaptive coaching suggestions."
            },
            NotificationChannel(
                "duo_comeback",
                "Never Miss Twice Comeback",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Supportive recovery prompts after a missed day."
            }
        )

        channels.forEach { manager.createNotificationChannel(it) }
    }
}
