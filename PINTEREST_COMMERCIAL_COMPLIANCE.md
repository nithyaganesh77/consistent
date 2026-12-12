# Pinterest Commercial Usage Compliance — DUO — Rise Together

**Official Pinterest Motivation Board:** `https://www.pinterest.com/nithyaganesh2352005/motivation/`  
**Status:** Verified compliant with official Pinterest Web Widgets & Developer Guidelines.

---

## 1. Implementation Method (Zero Scraping / Zero Hotlinking)
- DUO embeds the public Pinterest Motivation Board strictly via the **official Pinterest Web Widget library** (`https://assets.pinterest.com/js/pinit.js` / `data-pin-do="embedBoard"`).
- DUO does **not**:
  - Scrape Pinterest HTML or search results.
  - Call undocumented internal Pinterest APIs.
  - Extract or redistribute raw CDN `pinimg.com` image URLs without Pinterest widgets.
  - Auto-download copyrighted Pinterest posters for offline caching (offline fallback displays 100% original DUO-authored motivational text cards in `src/data/posterCategories.ts`).
  - Gate or paywall the Pinterest Motivation Board behind `DUO Pro` — the board remains **100% free** inside `DUO Free`.

---

## 2. Commercial Checklist for Play Store Launch
1. **Pinterest Attribution Preserved:** Every Pinterest Pin/Board card renders Pinterest's native interactive widget controls plus an explicit **"Open on Pinterest"** attribution link (`rel="noopener noreferrer"`). CSP headers (`public/_headers`) allow `https://assets.pinterest.com`, `https://widgets.pinterest.com`, and `https://www.pinterest.com` without weakening frame isolation elsewhere.
2. **Privacy & Cookie Opt-Out:** Because loading `pinit.js` from a third-party domain can set Pinterest analytics cookies, `/privacy` explicitly discloses the Pinterest Widget integration, and users can disable all external Pinterest widgets via **Profile → Privacy Settings → Disable external Pinterest embeds**.
3. **Pinterest Business Account Requirement:** Under Pinterest's Terms of Service / Developer Guidelines, using Pinterest boards inside a commercial app should use a **Pinterest Business Account** (free upgrade at `business.pinterest.com` — ₹0/month). Convert the creator account `nithyaganesh2352005` to a free Business account before commercial promotion on Google Play.
4. **User-Added Boards / Pins:** Users may optionally paste their own public Pinterest Pin or Board URLs (`pinterest.com` / `pin.it` validated cleanly) for personal viewing inside their private workspace.
