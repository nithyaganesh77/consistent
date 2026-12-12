package com.duo.risetogether

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Privacy-first native distraction detector powered exclusively by Android UsageStatsManager.
 * - Strictly NO AccessibilityService, NO screen recording, NO keylogging, NO notification interception.
 * - Requires explicit user opt-in via official Android Usage Access Settings.
 * - Processes raw UsageEvents strictly on-device and returns minimal aggregated summaries only.
 */
@CapacitorPlugin(name = "DistractionMonitor")
class DistractionMonitorPlugin : Plugin() {

    companion object {
        const val WORK_NAME = "duo_periodic_distraction_summary"
        const val CACHE_PREFS = "duo_distraction_cache"

        private val KNOWN_SOCIAL = setOf(
            "com.instagram.android",
            "com.facebook.katana",
            "com.facebook.lite",
            "com.snapchat.android",
            "com.zhiliaoapp.musically",
            "com.ss.android.ugc.trill",
            "com.twitter.android",
            "com.reddit.frontpage",
            "com.pinterest",
            "com.whatsapp",
            "org.telegram.messenger",
            "com.discord"
        )

        private val KNOWN_VIDEO = setOf(
            "com.google.android.youtube",
            "com.netflix.mediaclient",
            "com.amazon.avod.thirdpartyclient",
            "in.startv.hotstar",
            "tv.twitch.android.app"
        )

        fun hasUsageStatsPermission(context: Context): Boolean {
            val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager ?: return false
            val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                appOps.unsafeCheckOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(),
                    context.packageName
                )
            } else {
                @Suppress("DEPRECATION")
                appOps.checkOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(),
                    context.packageName
                )
            }
            return mode == AppOpsManager.MODE_ALLOWED
        }

        fun guessCategory(packageName: String, isGame: Boolean): String {
            if (isGame) return "games"
            if (KNOWN_SOCIAL.contains(packageName)) return "social"
            if (KNOWN_VIDEO.contains(packageName)) return "video"
            if (packageName.contains("chrome") || packageName.contains("browser") || packageName.contains("firefox")) {
                return "browser"
            }
            return "other"
        }

        data class TrackedAppRule(
            val packageName: String,
            val appLabel: String,
            val category: String,
            val classification: String // "distracting" | "productive" | "context_dependent"
        )

        data class FocusWindow(val startMs: Long, val endMs: Long)

        fun computeDistractionAggregate(
            context: Context,
            startMs: Long,
            endMs: Long,
            wakeTimeMs: Long?,
            focusWindows: List<FocusWindow>,
            rules: Map<String, TrackedAppRule>
        ): JSONObject {
            val result = JSONObject()
            if (!hasUsageStatsPermission(context)) {
                result.put("granted", false)
                result.put("dataSource", "unavailable")
                return result
            }

            val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager
            if (usm == null) {
                result.put("granted", false)
                result.put("dataSource", "unavailable")
                return result
            }

            val safeEnd = max(startMs + 1000L, endMs)
            val usageEvents = usm.queryEvents(startMs, safeEnd)
            val event = UsageEvents.Event()

            val activeStart = HashMap<String, Long>()
            val appDurationMs = HashMap<String, Long>()
            val appOpenings = HashMap<String, Int>()
            val hourlyDurationMs = LongArray(24)
            val hourlyOpenings = IntArray(24)

            var totalDistractionMs = 0L
            var totalDistractingOpenings = 0
            var socialMediaMs = 0L
            var focusDistractionOpenings = 0
            var focusDistractionMs = 0L
            var appSwitches = 0
            var lastForegroundPkg: String? = null
            var lastForegroundTs = 0L
            var firstDistractionAfterWakeMs: Long? = null

            fun inFocusWindow(ts: Long): Boolean {
                for (w in focusWindows) {
                    if (ts >= w.startMs && ts <= w.endMs) return true
                }
                return false
            }

            fun isRuleDistractingAt(rule: TrackedAppRule?, ts: Long): Boolean {
                if (rule == null) return false
                return when (rule.classification) {
                    "distracting" -> true
                    "context_dependent" -> inFocusWindow(ts)
                    else -> false
                }
            }

            val cal = Calendar.getInstance()

            while (usageEvents.hasNextEvent()) {
                usageEvents.getNextEvent(event)
                val pkg = event.packageName ?: continue
                if (pkg == context.packageName) continue
                val ts = event.timeStamp
                val type = event.eventType

                val isResumed = type == UsageEvents.Event.MOVE_TO_FOREGROUND ||
                    (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && type == UsageEvents.Event.ACTIVITY_RESUMED)
                val isPaused = type == UsageEvents.Event.MOVE_TO_BACKGROUND ||
                    (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && type == UsageEvents.Event.ACTIVITY_PAUSED)

                val rule = rules[pkg]

                if (isResumed) {
                    if (lastForegroundPkg != null && lastForegroundPkg != pkg && (ts - lastForegroundTs) in 1..45_000L) {
                        appSwitches++
                    }
                    lastForegroundPkg = pkg
                    lastForegroundTs = ts

                    if (isRuleDistractingAt(rule, ts)) {
                        activeStart[pkg] = ts
                        totalDistractingOpenings++
                        appOpenings[pkg] = (appOpenings[pkg] ?: 0) + 1

                        cal.timeInMillis = ts
                        val hr = cal.get(Calendar.HOUR_OF_DAY)
                        hourlyOpenings[hr]++

                        if (inFocusWindow(ts)) {
                            focusDistractionOpenings++
                        }
                        if (wakeTimeMs != null && ts >= wakeTimeMs && firstDistractionAfterWakeMs == null) {
                            firstDistractionAfterWakeMs = ts
                        }
                    }
                } else if (isPaused) {
                    val started = activeStart.remove(pkg) ?: continue
                    val delta = (ts - started).coerceIn(0L, 4 * 3600_000L) // cap single runaway event at 4h
                    if (delta > 0L) {
                        totalDistractionMs += delta
                        appDurationMs[pkg] = (appDurationMs[pkg] ?: 0L) + delta
                        if (rule?.category == "social") {
                            socialMediaMs += delta
                        }
                        if (inFocusWindow(started) || inFocusWindow(ts)) {
                            focusDistractionMs += delta
                        }
                        cal.timeInMillis = started
                        val hr = cal.get(Calendar.HOUR_OF_DAY)
                        hourlyDurationMs[hr] += delta
                    }
                }
            }

            // Close any session still active at endMs
            for ((pkg, started) in activeStart) {
                val delta = (safeEnd - started).coerceIn(0L, 60 * 60_000L)
                if (delta > 0L) {
                    val rule = rules[pkg]
                    totalDistractionMs += delta
                    appDurationMs[pkg] = (appDurationMs[pkg] ?: 0L) + delta
                    if (rule?.category == "social") socialMediaMs += delta
                    if (inFocusWindow(started)) focusDistractionMs += delta
                    cal.timeInMillis = started
                    hourlyDurationMs[cal.get(Calendar.HOUR_OF_DAY)] += delta
                }
            }

            var peakHour: Int? = null
            var peakMs = 0L
            val hourlyArr = JSONArray()
            for (h in 0..23) {
                val mins = (hourlyDurationMs[h] / 60_000.0).roundToInt()
                if (hourlyDurationMs[h] > peakMs) {
                    peakMs = hourlyDurationMs[h]
                    peakHour = h
                }
                if (mins > 0 || hourlyOpenings[h] > 0) {
                    hourlyArr.put(
                        JSONObject()
                            .put("hourOfDay", h)
                            .put("distractionMinutes", mins)
                            .put("openingsCount", hourlyOpenings[h])
                    )
                }
            }

            val breakdownArr = JSONArray()
            var topAppLabel: String? = null
            var topAppMs = -1L

            val allPkgs = (appDurationMs.keys + appOpenings.keys).distinct()
            val sortedPkgs = allPkgs.sortedByDescending { appDurationMs[it] ?: 0L }
            for (pkg in sortedPkgs) {
                val durMs = appDurationMs[pkg] ?: 0L
                val opens = appOpenings[pkg] ?: 0
                val rule = rules[pkg]
                val label = rule?.appLabel ?: pkg
                if (durMs > topAppMs) {
                    topAppMs = durMs
                    topAppLabel = label
                }
                breakdownArr.put(
                    JSONObject()
                        .put("packageName", pkg)
                        .put("appLabel", label)
                        .put("category", rule?.category ?: "other")
                        .put("minutes", (durMs / 60_000.0).roundToInt())
                        .put("openings", opens)
                )
            }

            val totalMinutes = (totalDistractionMs / 60_000.0).roundToInt()
            val avgSessionMin = if (totalDistractingOpenings > 0) {
                ((totalDistractionMs / 60_000.0) / totalDistractingOpenings * 10.0).roundToInt() / 10.0
            } else {
                0.0
            }

            val firstWakeStr = firstDistractionAfterWakeMs?.let {
                SimpleDateFormat("HH:mm", Locale.US).format(Date(it))
            }

            result.put("granted", true)
            result.put("dataSource", "android_usage_stats")
            result.put("totalDistractionMinutes", totalMinutes)
            result.put("distractingOpenings", totalDistractingOpenings)
            result.put("appSwitches", appSwitches)
            result.put("socialMediaMinutes", (socialMediaMs / 60_000.0).roundToInt())
            result.put("focusDistractionOpenings", focusDistractionOpenings)
            result.put("focusDistractionMinutes", (focusDistractionMs / 60_000.0).roundToInt())
            result.put("firstDistractionAfterWakeTime", firstWakeStr ?: JSONObject.NULL)
            result.put("peakDistractionHour", peakHour ?: JSONObject.NULL)
            result.put("avgSessionMinutes", avgSessionMin)
            result.put("topDistractingApp", topAppLabel ?: JSONObject.NULL)
            result.put("appBreakdown", breakdownArr)
            result.put("hourlyBreakdown", hourlyArr)
            return result
        }
    }

    @PluginMethod
    fun checkUsagePermission(call: PluginCall) {
        val granted = hasUsageStatsPermission(context)
        val res = JSObject()
            .put("granted", granted)
            .put("androidVersion", Build.VERSION.SDK_INT)
            .put("supportsUsageStats", true)
        call.resolve(res)
    }

    @PluginMethod
    fun openUsageAccessSettings(call: PluginCall) {
        try {
            val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
                data = Uri.parse("package:${context.packageName}")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            call.resolve(JSObject().put("opened", true))
        } catch (_: Exception) {
            try {
                val fallback = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(fallback)
                call.resolve(JSObject().put("opened", true))
            } catch (e: Exception) {
                call.reject("Unable to open Android Usage Access settings: ${e.message}")
            }
        }
    }

    @PluginMethod
    fun getInstalledLaunchableApps(call: PluginCall) {
        val pm = context.packageManager
        val launchIntent = Intent(Intent.ACTION_MAIN, null).apply {
            addCategory(Intent.CATEGORY_LAUNCHER)
        }
        val resolveInfos = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.queryIntentActivities(launchIntent, PackageManager.ResolveInfoFlags.of(0L))
        } else {
            @Suppress("DEPRECATION")
            pm.queryIntentActivities(launchIntent, 0)
        }

        val seen = HashSet<String>()
        val list = JSArray()
        for (ri in resolveInfos) {
            val pkg = ri.activityInfo?.packageName ?: continue
            if (pkg == context.packageName || !seen.add(pkg)) continue
            val label = ri.loadLabel(pm)?.toString()?.trim().takeIf { !it.isNullOrEmpty() } ?: pkg
            val appInfo = ri.activityInfo?.applicationInfo
            val isGame = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && appInfo != null) {
                appInfo.category == ApplicationInfo.CATEGORY_GAME
            } else {
                false
            }
            val category = guessCategory(pkg, isGame)
            val suggestedClassification = when (category) {
                "social", "games" -> "distracting"
                "video" -> "context_dependent"
                else -> "productive"
            }
            list.put(
                JSObject()
                    .put("packageName", pkg)
                    .put("appLabel", label)
                    .put("category", category)
                    .put("classification", suggestedClassification)
            )
        }
        call.resolve(JSObject().put("apps", list))
    }

    private fun parseRules(arr: JSArray?): Map<String, TrackedAppRule> {
        val map = HashMap<String, TrackedAppRule>()
        if (arr == null) return map
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val pkg = obj.optString("packageName", "").trim()
            if (pkg.isEmpty()) continue
            map[pkg] = TrackedAppRule(
                packageName = pkg,
                appLabel = obj.optString("appLabel", pkg),
                category = obj.optString("category", "other"),
                classification = obj.optString("classification", "distracting")
            )
        }
        return map
    }

    private fun parseFocusWindows(arr: JSArray?): List<FocusWindow> {
        val list = ArrayList<FocusWindow>()
        if (arr == null) return list
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val s = obj.optLong("startMs", 0L)
            val e = obj.optLong("endMs", 0L)
            if (s > 0L && e > s) list.add(FocusWindow(s, e))
        }
        return list
    }

    @PluginMethod
    fun queryDailyDistractionSummary(call: PluginCall) {
        val now = System.currentTimeMillis()
        val cal = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val startMs = call.getLong("startMs") ?: cal.timeInMillis
        val endMs = call.getLong("endMs") ?: now
        val wakeTimeMs = call.getLong("wakeTimeMs")
        val rules = parseRules(call.getArray("distractingApps"))
        val focusWindows = parseFocusWindows(call.getArray("focusWindows"))

        // Persist latest rules locally for optional WorkManager periodic refresh
        context.getSharedPreferences(CACHE_PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString("tracked_rules_json", call.getArray("distractingApps")?.toString() ?: "[]")
            .apply()

        val json = computeDistractionAggregate(context, startMs, endMs, wakeTimeMs, focusWindows, rules)
        call.resolve(JSObject.fromJSONObject(json))
    }

    @PluginMethod
    fun queryFocusWindowDistractions(call: PluginCall) {
        val startMs = call.getLong("startMs") ?: return call.reject("Missing startMs")
        val endMs = call.getLong("endMs") ?: System.currentTimeMillis()
        val rules = parseRules(call.getArray("distractingApps"))
        val windows = listOf(FocusWindow(startMs, endMs))
        val json = computeDistractionAggregate(context, startMs, endMs, null, windows, rules)
        call.resolve(JSObject.fromJSONObject(json))
    }

    @PluginMethod
    fun schedulePeriodicMonitor(call: PluginCall) {
        val enabled = call.getBoolean("enabled") ?: false
        val intervalMinutes = max(15L, (call.getInt("intervalMinutes") ?: 30).toLong())
        val wm = WorkManager.getInstance(context)

        context.getSharedPreferences(CACHE_PREFS, Context.MODE_PRIVATE)
            .edit()
            .putBoolean("tracking_enabled", enabled)
            .apply()

        if (!enabled) {
            wm.cancelUniqueWork(WORK_NAME)
            call.resolve(JSObject().put("scheduled", false))
            return
        }

        val req = PeriodicWorkRequestBuilder<DistractionSummaryWorker>(intervalMinutes, TimeUnit.MINUTES)
            .build()
        wm.enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.UPDATE, req)
        call.resolve(JSObject().put("scheduled", true).put("intervalMinutes", intervalMinutes))
    }

    @PluginMethod
    fun getCachedWorkerSnapshot(call: PluginCall) {
        val raw = context.getSharedPreferences(CACHE_PREFS, Context.MODE_PRIVATE)
            .getString("latest_summary_json", null)
        if (raw.isNullOrBlank()) {
            call.resolve(JSObject().put("available", false))
            return
        }
        try {
            val parsed = JSONObject(raw)
            call.resolve(JSObject().put("available", true).put("summary", JSObject.fromJSONObject(parsed)))
        } catch (_: Exception) {
            call.resolve(JSObject().put("available", false))
        }
    }

    @PluginMethod
    fun clearLocalCache(call: PluginCall) {
        context.getSharedPreferences(CACHE_PREFS, Context.MODE_PRIVATE).edit().clear().apply()
        WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
        call.resolve(JSObject().put("cleared", true))
    }
}
