package com.duo.risetogether

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import java.util.Calendar

/**
 * Deferrable Android WorkManager task (minimum 15-minute OS-compliant interval).
 * Aggregates today's UsageStats summary strictly on-device when user has opted in and
 * granted Usage Access. Never monitors other users, never runs an aggressive foreground service.
 */
class DistractionSummaryWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : Worker(appContext, workerParams) {

    override fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences(
            DistractionMonitorPlugin.CACHE_PREFS,
            Context.MODE_PRIVATE
        )
        val enabled = prefs.getBoolean("tracking_enabled", false)
        if (!enabled || !DistractionMonitorPlugin.hasUsageStatsPermission(applicationContext)) {
            return Result.success()
        }

        return try {
            val rulesRaw = prefs.getString("tracked_rules_json", "[]") ?: "[]"
            val rulesArr = JSONArray(rulesRaw)
            val rules = HashMap<String, DistractionMonitorPlugin.Companion.TrackedAppRule>()
            for (i in 0 until rulesArr.length()) {
                val o = rulesArr.optJSONObject(i) ?: continue
                val pkg = o.optString("packageName", "").trim()
                if (pkg.isEmpty()) continue
                rules[pkg] = DistractionMonitorPlugin.Companion.TrackedAppRule(
                    packageName = pkg,
                    appLabel = o.optString("appLabel", pkg),
                    category = o.optString("category", "other"),
                    classification = o.optString("classification", "distracting")
                )
            }

            val now = System.currentTimeMillis()
            val startOfDay = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, 0)
                set(Calendar.MINUTE, 0)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }.timeInMillis

            val summary = DistractionMonitorPlugin.computeDistractionAggregate(
                context = applicationContext,
                startMs = startOfDay,
                endMs = now,
                wakeTimeMs = null,
                focusWindows = emptyList(),
                rules = rules
            )
            summary.put("refreshedAtMs", now)

            prefs.edit().putString("latest_summary_json", summary.toString()).apply()
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }
}
