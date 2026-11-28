# Offline Quick-Start Guide — FieldPulse Hybrid (Personal & Sovereign)

Anyone can run **FieldPulse Hybrid** with zero cloud dependency—either directly in a browser or on a 100% air-gapped PC.

---

## Option A: Instant Browser Use (10 Seconds, Zero Install)
1. Open the live app once while online: **https://jy4844.github.io/fieldpulse-hybrid/**
2. Choose your mission scale in the top bar:
   - **`Personal / Family`**: Earthquake, power outage, gas leak, medication cold-chain, and private personal notes (`PRIVATE — DEVICE ONLY`).
   - **`National / Sovereign`**: Substation / cooling / tunnel critical infrastructure, ICS-214/OSHA dispatch, `RESTRICTED — AIR-GAP ONLY` MAC lock.
3. Turn on **Airplane Mode** (or click **`Offline (Dead Zone)`**) — triage, FLIR/photo edge compression, SHA-256 hash-chaining, and AES-256-GCM encrypted `.enc.json` handoffs continue working with **0 KB cloud traffic**.

---

## Option B: Unlock Full On-Device Gemini Nano AI in Chrome (Maximum Offline Performance)
To run Google's local **Gemini Nano** model directly inside Chrome with zero cloud calls:
1. Use **Chrome 138+** (Desktop).
2. Open `chrome://flags` and enable:
   - `#optimization-guide-on-device-model` → **Enabled BypassPerfRequirement**
   - `#prompt-api-for-gemini-nano` → **Enabled**
3. Restart Chrome, open `chrome://components`, find **Optimization Guide On Device Model**, and click **Check for update** to download the local model once.
4. Reload **FieldPulse Hybrid** — the telemetry bar will automatically switch to **`Chrome Built-in AI (Live Gemini Nano On-Device)`**.

---

## Option C: 100% Air-Gapped Local Deployment (No Internet Required)
For government, disaster-response, or offline field laptops:

```bash
git clone https://github.com/JY4844/fieldpulse-hybrid.git
cd fieldpulse-hybrid
npm install
npm run build
# Serve the static `out/` folder on any offline LAN or localhost:
npx serve out
```

To enable **live Firebase Cloud Gemini 2.5 Flash + App Check** when online:
1. Copy `.env.local.example` to `.env.local`.
2. Fill in `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`, and `NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY` (reCAPTCHA v3).
3. Rebuild (`npm run build`) or run `npm run dev`.
