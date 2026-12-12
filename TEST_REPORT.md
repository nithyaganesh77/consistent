# DUO — Rise Together: Comprehensive Test & Verification Report

**Updated:** 2026-12-12 (Asia/Kolkata)
**Production URL Verified:** https://duo-rise-together.pages.dev (`https://11283058.duo-rise-together.pages.dev`)
**Signed Android APK Verified:** `D:\git\consistent\release-apks\duo-rise-together-v2.2.0-release-signed.apk` (`v2.2.0`, `versionCode 4`)

## 1. Automated, Simulation, Live Web & Android Verification Summary

| Suite / Command | Result | Scope Verified |
|---|---|---|
| `npm run typecheck` (`tsc --noEmit`) | **PASS (0 errors)** | Strict TypeScript across frontend, AI/RL engines, Capacitor native bridges, and tests |
| `npm run lint` (`eslint src`) | **PASS (0 errors, 0 warnings)** | React Hooks, ESLint 10, TypeScript rules |
| `npm test` (`vitest run`, v5.1.2) | **PASS (7 files, 35/35 tests)** | Core logic, username auth, cloud sync, privacy, multi-account E2E, + 5 AI/RL/Coach tests & 400-episode LinUCB simulation |
| `npm run build` (`vite build`) | **PASS (18.83s)** | Clean code-split `dist/` bundle (`index` `523.03 kB`) |
| `npm run scan:secrets` | **PASS (0 findings)** | Zero exposed secrets across `src/`, `public/`, `supabase/`, and `dist/` |
| `npm run test:e2e:browser` (local Chrome) | **PASS (10/10 checks)** | Mobile `390×844` (0px overflow) & desktop `1280×800`, interactive UI flows, 0 page/console errors |
| `node scripts/verify-production-full.mjs https://duo-rise-together.pages.dev` | **PASS (8/8 checks)** | Live Production HTTPS + live DUO Supabase + cross-device sync + 9-table RLS + automatic temporary QA account cleanup |
| Android Gradle Build + `apksigner.jar` (`node scripts/build-android-apk.mjs release`) | **PASS (`v2.2.0`, `versionCode 4`)** | Built & verified Signed Release APK (`4,575,225` bytes, SHA-256 `6ac4344152880e043409fee50f5be2858e7b4207db5f7f1a4cfe7998a48e9949`) |
| Android Emulator ADB Verification (`Medium_Phone_API_36.0`) | **PASS (0 crashes)** | Streamed `v2.2.0` Signed Release APK install (`Success`), COLD launch (`PID 2645`), `0` fatal crashes |

## 2. Offline RL Policy Evaluation Results (`src/test/ai-rl-and-distraction.test.ts`)
- Evaluated Disjoint Ridge-Regularized LinUCB (`λ = 2.0`, `α = 0.28`, `d = 10` features, `12` actions) vs a fixed rule-based baseline over **400 deterministic episodes**:
  - Outperformed the fixed baseline on **both** average normalized reward and habit completion rate with **0 notification budget violations**.
