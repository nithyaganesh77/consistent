# DUO — Privacy-First Android Distraction Detection

## 1. Permitted Native Architecture
Implemented natively in Kotlin inside `android/app/src/main/java/com/duo/risetogether/`:
- **`DistractionMonitorPlugin.kt` (`@CapacitorPlugin(name = "DistractionMonitor")`)**: Uses Android's official `UsageStatsManager` (`queryEvents`) and `AppOpsManager` (`OPSTR_GET_USAGE_STATS`) strictly on the user's own device.
- **`DistractionSummaryWorker.kt` (Android WorkManager)**: Optional deferrable periodic aggregation (minimum 15-minute OS-compliant interval) that refreshes today's on-device aggregate snapshot when opted in.
- **Strictly Prohibited & Absent:** Zero `AccessibilityService`, zero screen recording, zero notification interception, zero keylogging, zero browser history extraction, zero aggressive app-killing, and zero friend device monitoring.

## 2. Explicit Opt-In & User Control
- **Off by default (`distractionTrackingEnabled = false`).**
- **Transparent Consent:** `AI Insights → Privacy & Apps` explains exactly why Usage Access is requested before opening Android's official `Settings.ACTION_USAGE_ACCESS_SETTINGS`.
- **Graceful Denial & Revocation:** Declining or revoking `PACKAGE_USAGE_STATS` keeps all habit tracking, characters, Pinterest boards, focus timer, and coaching 100% functional; unavailable metrics clearly render as `Unavailable` (never `0`).
- **Per-App Classification:** Users mark apps as `Distracting` (counts anytime), `Context-Dependent` (e.g., YouTube counts only during active focus windows), or `Productive` (excluded).

## 3. On-Device Metrics Computed
- Total foreground distracting duration & distracting app openings
- Rapid app switching (`< 45s` foreground transitions)
- Social media duration
- Distraction openings & duration during planned Focus sessions
- First distracting app opening after morning wake-up check-in (when observable)
- Peak distraction hour, average distraction session duration, and per-app/hourly breakdowns

## 4. Known Android OS Limitations
- Background WorkManager execution is deferrable and subject to OEM battery optimization and Doze mode — continuous real-time interruption alerts are intentionally not promised.
- Application foreground time alone never proves mental state, attention quality, or off-phone distractions (users can optionally log manual non-phone interruptions in Focus Mode and Distractions).
