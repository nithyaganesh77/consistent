# DUO — Android Studio & Capacitor Setup Guide

## 1. Verified Local Environment
- **Package ID:** `com.duo.risetogether`
- **App Name:** `DUO — Rise Together`
- **Version:** `2.0.0` (`versionCode: 2`)
- **Capacitor:** `7.x` (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capacitor/local-notifications`, `@capacitor/splash-screen`, `@capacitor/status-bar`, `@capacitor/preferences`)
- **Native Toolchain Verified:** Android Studio bundled OpenJDK `21.0.6` (`C:\Program Files\Android\Android Studio\jbr`), Android SDK `android-35` / `android-36`, Build Tools `36.0.0`, Gradle `8.11.1`, Kotlin `2.0.21`.

## 2. Native Android Features Implemented
- Bundled compiled React+Vite frontend inside `android/app/src/main/assets/public/` served over `https://localhost` (`capacitor.config.ts`) — NOT a bare remote WebView shortcut.
- Original DUO PNG launcher icons across all `mipmap-*` densities + dark splash screen (`#09090B`) + Android dark mode & safe-area support.
- Hardware back-button handling (closes open modals → returns to Home → minimizes cleanly) and deep links (`com.duo.risetogether://auth/recovery`, `com.duo.risetogether://open/ai`, and `https://duo-rise-together.pages.dev`).
- **Android Keystore (`SecureKeystorePlugin.kt`):** Hardware-backed AES-256-GCM encryption for Supabase Auth session tokens (`duo_secure_keystore_prefs`, excluded from cloud/device backups via `data_extraction_rules.xml`).
- **Native Notification Channels (`MainActivity.kt`):** `duo_habits`, `duo_wakeup`, `duo_focus`, `duo_ai_coach`, `duo_comeback` with `@capacitor/local-notifications` scheduling & Web Push deduplication.

## 3. Opening in Android Studio
1. Run `npm run cap:sync` to build `dist/` and sync native Android assets.
2. Open the `android/` directory in Android Studio (`File → Open → D:\git\consistent\android`).
3. Ensure `android/local.properties` points to your Android SDK path (`sdk.dir=...`, gitignored).
4. Run on an emulator or USB-debugging Android phone directly from Android Studio, or build APKs via CLI (`npm run android:build:debug` / `npm run android:build:release`).
