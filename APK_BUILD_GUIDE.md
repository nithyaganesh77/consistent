# DUO — Signed Android APK Build, Installation & Upgrade Guide

## 1. Verified Built APK Artifacts (`v2.0.0`, `versionCode 2`)
Generated locally via `node scripts/build-android-apk.mjs both` and verified with Android SDK `apksigner`:

| Artifact | Local Path | Size | SHA-256 Checksum |
|---|---|---:|---|
| **Signed Release APK (Daily Use)** | `D:\git\consistent\release-apks\duo-rise-together-v2.0.0-release-signed.apk` | `4.36 MB` | `ECA7AEF68E9B3BA7A880E78B97291E0058B4C78CA918913E548B206183768498` |
| **Debug APK (Testing)** | `D:\git\consistent\release-apks\duo-rise-together-v2.0.0-debug.apk` | `5.55 MB` | `2E7C95BF301D073E37BDD96B54A482AC9458469122BA807292777526B11CBD97` |

- **Signing Certificate DN:** `CN=DUO Rise Together, OU=Mobile, O=DUO, L=Bengaluru, ST=KA, C=IN`
- **Certificate SHA-256 Digest:** `15aa95651b4920064e5ce05da7a377b4ba6737481a0c630817355bb5cb3f7df5`
- **Persistent Keystore Location (Outside Git):** `C:\Users\Nithya Ganesh\.duo-android-signing\duo-release.keystore`
- **Signing Config (Gitignored):** `android/keystore.properties` *(never committed to GitHub)*

> **Important:** Back up `C:\Users\Nithya Ganesh\.duo-android-signing\duo-release.keystore` and `android/keystore.properties` privately (e.g., encrypted password manager or offline USB). Keeping the exact same signing key allows all future `versionCode 3+` APK updates to install directly over existing data without uninstalling.

## 2. Rebuilding Future Versions
1. Increment `versionCode` (e.g., `2 → 3`) and `versionName` (e.g., `"2.0.0" → "2.1.0"`) in `android/app/build.gradle`.
2. Run:
   ```bash
   npm run build
   npm run android:build:release
   ```
3. Share the newly signed APK from `release-apks/` directly with your friend via USB, Quick Share, Google Drive private link, or WhatsApp document transfer.

## 3. Installing the APK on Android Phones
1. Copy `duo-rise-together-v2.0.0-release-signed.apk` to your Android phone.
2. Tap the APK in your phone's **Files** app → if prompted, allow **Install unknown apps** for Files/Chrome.
3. Tap **Install** → launch **DUO — Rise Together** and sign in with your existing `@username` and password (all cloud habits, character levels, and DUO room sync automatically with the web app).
4. *(Optional)* Open **AI Insights → Privacy & Apps → Open Android Usage Access Settings** to enable on-device distraction detection, and **Profile → Settings → Sync Native Android Reminders** for native local notifications.

## 4. Upgrading Without Losing Data
Simply install any future release APK signed with the same persistent keystore (`duo-release.keystore`) over the existing installation — Android preserves local IndexedDB/Keystore data and Supabase cloud data automatically.
