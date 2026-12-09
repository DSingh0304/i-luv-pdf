# Monetization: Google AdSense & Buy Me a Coffee Strategy

## 1. Google AdSense Integration (Policy-Compliant & Zero-CLS)

### A. AdSense Approval Readiness Checklist
Google AdSense rejects thin "tool-only" sites unless they look like a complete, trustworthy web product. Before applying:
- [ ] **Required Pages:** `/about`, `/privacy` (explicitly mentioning Google AdSense cookies, DART/personalized ads, and local-vs-ephemeral file handling), `/terms`, and `/contact`.
- [ ] **Rich Tool Content:** Each `/tools/[slug]` page includes a concise "How it works", "Privacy guarantee", and "FAQ" section below the tool workspace (great for both SEO and AdSense content-value review).
- [ ] **`public/ads.txt`:** Configured with `google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0`.
- [ ] **Custom Domain + HTTPS:** Verified in Google Search Console.

### B. Consent Management Platform (CMP) & Consent Mode v2
- Required for EEA/UK/Switzerland traffic:
  - Initialize `gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' })` **before** loading Google scripts.
  - Use a lightweight Google-certified CMP (or Google Funding Choices built into AdSense) so `adsbygoogle.js` respects user consent automatically.

### C. Zero-CLS `<AdSlot />` Architecture
- **Placement Map:**
  1. **Homepage:** 1 responsive horizontal banner *below* the Hero Dropzone and *above* the Tool Grid (`min-h-[90px]`).
  2. **Tool Pages (`/tools/[slug]`):**
     - Desktop: 1 right-rail `300x250` or `300x600` sticky sidebar slot (`min-h-[250px]`) + 1 bottom banner below the FAQ.
     - Mobile: 1 `320x100` banner below the tool workspace (never above the dropzone!).
  3. **Post-Processing / Download Screen:** 1 `336x280` rectangle placed `>= 32px` below the primary **Download PDF** button (prevents accidental clicks).
- **Ad-Blocker Graceful Fallback:** Detect failed script load or collapsed `ins.adsbygoogle` height and render a clean `<SupportBmcCard compact />` instead of an empty white box.

---

## 2. Buy Me a Coffee (BMC) Funding Section

### A. Philosophy: Gratitude Over Paywalls
Never lock basic tools behind paywalls or force 10-second countdown timers. Instead, convert happy users at the **peak moment of value** (right after their PDF finishes processing in <1 second).

### B. Touchpoints
1. **Top Navbar Pill:** Subtle coffee icon + `Support` link (`--accent-bmc` `#FFDD00` hover).
2. **Post-Download Gratitude Card (`<SupportBmcCard />`):**
   - Appears smoothly alongside the Download button:
     *"Processed locally in 0.4s — zero uploads, zero watermarks. Enjoying I-Luv-PDF? Buy me a coffee to keep the servers running!"*
   - Direct link to `https://www.buymeacoffee.com/<your-handle>` (`target="_blank" rel="noopener noreferrer"`).
3. **Dedicated `/support` Page & Footer Widget:**
   - **Open Cost Transparency:** Simple static/JSON config showing monthly VPS + R2 + Domain costs (e.g., `$24/mo`) vs community support goal.
   - **Official BMC Widget / Embed:** Lazy-loaded only on `/support` or via user interaction so it adds **0 KB** to the main bundle and doesn't hurt LCP.
4. **Optional Webhook (Future Phase):** Buy Me a Coffee webhook → Edge KV / Redis to display a "Recent Supporters" thank-you ticker on `/support`.
