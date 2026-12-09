---
name: adsense-bmc-compliance
description: Guidelines for implementing Google AdSense (Consent Mode v2, ads.txt, zero-CLS slots) and Buy Me a Coffee funding sections in I-Luv-PDF.
---

# Skill: AdSense & Buy Me a Coffee Compliance

Use this skill when creating or modifying ad slots, cookie consent banners, `ads.txt`, or Buy Me a Coffee funding UI.

## 1. Google AdSense Rules (Mandatory)
- **Consent Mode v2:** Never inject `adsbygoogle.js` until the CMP (Consent Management Platform) has initialized default consent states (`ad_storage`, `ad_user_data`, `ad_personalization` = `'denied'` by default in EEA/UK until user accepts).
- **`ads.txt`:** Serve `/ads.txt` from `public/ads.txt` with the exact publisher ID from `NEXT_PUBLIC_ADSENSE_CLIENT_ID`.
- **Zero CLS (`CLS = 0.00`):** Every `<AdSlot />` must have a fixed `min-h` and `w-full` wrapper matching the ad format (`90px` leaderboard, `250px` rectangle) so the page never jumps when ads load.
- **No Accidental Clicks:** Maintain at least `24px` (`gap-6` / `my-6`) separation from Dropzone, Process, and Download buttons. Never overlay ads on PDF previews or modals.
- **Ad-Blocker / Declined Consent Fallback:** Render a clean, low-profile Buy Me a Coffee card inside the reserved container rather than an empty broken box.

## 2. Buy Me a Coffee (BMC) Integration Rules
- **Non-Blocking:** Never paywall or delay any PDF tool. All tools remain 100% free.
- **High-Intent Placement:**
  1. Top navbar subtle `Support` pill.
  2. Post-download gratitude card (`<SupportBmcCard />`) shown *after* the user's file is ready.
  3. Dedicated `/support` section or footer transparency block explaining hosting/worker costs.
- **Design:** Use `--accent-bmc` (`#FFDD00`) with `#0F172A` text and accessible contrast (`>= 4.5:1`).
