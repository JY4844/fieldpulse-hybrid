# FieldPulse Hybrid — Devpost Submission Copy (#BuildHybridAI 2026)

## Project Name
FieldPulse Hybrid

## Tagline (<= 140 chars)
Offline-first field triage & speculative cloud reconciliation: instant on-device checklists at 0 bars, cross-sector cascade discovery online.

## Links
- **Live Demo (GitHub Pages)**: https://jy4844.github.io/fieldpulse-hybrid/
- **GitHub Repository (Apache-2.0)**: https://github.com/JY4844/fieldpulse-hybrid

## Built With
- `firebase`
- `firebase-ai-logic`
- `firebase-app-check`
- `gemini-nano`
- `gemini-2.5-flash`
- `chrome-built-in-ai`
- `nextjs`
- `typescript`
- `indexeddb`
- `html5-canvas`

---

## Project Story (Paste into Devpost "About the project")

### Inspiration
Utility technicians, disaster-response teams, and industrial field inspectors routinely work in **cellular dead zones**—underground cable tunnels, concrete high-voltage substations, and remote solar/wind sites. Cloud-only AI assistants fail completely at 0 bars, yet isolated on-device models can only see **one local incident at a time**, missing dangerous cross-sector cascading failures across a facility.

We asked: *What if Hybrid AI wasn't just a fallback—what if on-device and cloud models played two distinct, complementary roles across connectivity boundaries?*

### What it does
**FieldPulse Hybrid** is an offline-first Field Command Console built on **Firebase AI Logic** (`firebase/ai`), **Chrome Built-in AI (Gemini Nano)**, and **Firebase App Check**:

1. **Instant On-Device Triage at 0 Bars (`InferenceMode.ONLY_ON_DEVICE` / `PREFER_ON_DEVICE`)**:
   - Captures field reports (via typing, presets, or **Web Speech API voice dictation**) and generates structured severity triage (`P1–P4`), interactive safety checklists, and PPE/equipment manifests locally with **0 KB of cloud traffic**.
   - Runs **in-browser Canvas edge compression & FLIR thermal hotspot analysis** on attached field photos—shrinking raw ~2.45 MB camera images by **~99%** into compact ~10 KB visual-telemetry deltas persisted in **IndexedDB** (`fieldpulse-hybrid-db`), surviving full page reloads in Airplane Mode.
2. **Speculative Cloud Reconciliation on Reconnect (`InferenceMode.ONLY_IN_CLOUD` + Firebase App Check)**:
   - The moment connectivity returns (`Offline → Online`), flushes only the compact structured JSON deltas + compressed thermal evidence to **Cloud Gemini (`gemini-2.5-flash`)** protected by **Firebase App Check (`initializeAppCheck` + `getToken` with `useLimitedUseAppCheckTokens: true`)**.
   - Performs **cross-sector root-cause synthesis** that no isolated offline report could detect alone—for example, correlating a Sector B `-18 PSI` glycol cooling drop with a Sector A `94.2°C` transformer thermal spike into a **P1-CRITICAL cascading thermal-runaway alert**, plotting dashed correlation arcs on an **Interactive Facility Sector Map (SVG)** and rendering explicit **Local-vs-Cloud Severity Diff** badges.
3. **Sovereign / Critical-Infrastructure Air-Gap Security & Anti-Tamper Defense**:
   - **Mandatory Access Control (MAC) Egress Lock**: Marking an incident `RESTRICTED — AIR-GAP ONLY` mathematically hard-blocks it from ever entering a Cloud Gemini payload (even after reconnect), locking it strictly to `ONLY_ON_DEVICE`.
   - **Zero-Internet Encrypted File Handoff (`AES-256-GCM` + `PBKDF2-SHA256-100K` + `SHA-256`)**: Export tamper-evident `.enc.json` bundles via Web Crypto API for USB/LAN/AirDrop transfer to another offline terminal, with instant tamper detection on import.
   - **SHA-256 Hash-Chained Chain-of-Custody & Emergency Zeroize**: Every field log is hash-chained (`prevHash → recordHash`) for forensic verification, paired with one-click **Emergency Terminal Zeroize** (wipes IndexedDB, localStorage, cached FLIR frames, and PIN from memory) and automatic **Zero-Trust Pre-Cloud Sanitization** (IPs, secrets, GPS, operator IDs redacted before any App Check-attested Cloud call).
4. **Judge-Ready 4-Mode Hybrid Routing Lab & ICS-214 Export**:
   - Built-in **Network Simulator (`Offline Dead Zone` / `2G Spotty` / `Online 4G/Wi-Fi`)** + live `navigator.onLine` detection.
   - One-click **4-Mode Hybrid Benchmark** comparing `ONLY_ON_DEVICE`, `PREFER_ON_DEVICE`, `PREFER_IN_CLOUD`, and `ONLY_IN_CLOUD` side-by-side (path, latency, cloud bytes sent, graceful degradation).
   - One-click **ICS-214 / OSHA Field Dispatch Report Export** in Markdown and JSON.

### How we built it
- **Firebase AI Logic Hybrid SDK (`src/lib/firebase.ts`, `src/lib/hybridTriage.ts`)**: Initializes `getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })` and `getGenerativeModel(ai, { mode, onDeviceParams, inCloudParams })` with strict JSON schemas (`responseConstraint` on-device / `Schema.object` in-cloud) and multimodal `inlineData` image parts.
- **Firebase App Check (`src/lib/firebase.ts`)**: Configures `ReCaptchaV3Provider` (or `CustomProvider` + `FIREBASE_APPCHECK_DEBUG_TOKEN` for local/demo verification) and probes live token issuance via `getToken()`.
- **Zero-Config Judge Experience**: Works out-of-the-box on GitHub Pages with Chrome Built-in AI (`window.LanguageModel`) and an explicit edge fallback when neither `.env.local` keys nor Gemini Nano are present, so every judge can test the full 3-step offline-to-cloud cascade in 15 seconds.
- **Offline Persistence & Edge Vision (`src/lib/offlineStore.ts`, `src/lib/thermalVision.ts`)**: IndexedDB outbox + HTML5 Canvas thermal hotspot ROI estimator and JPEG edge compressor.

### Challenges we ran into
- Designing a clean schema contract that stays strictly compatible across both Chrome's on-device `responseConstraint` JSON Schema and Firebase AI Logic's cloud `Schema.object` definitions.
- Making sure raw multi-megabyte field photos never stall a spotty 2G uplink while still giving Cloud Gemini enough visual evidence on reconnect.

### Accomplishments that we're proud of
- Demonstrating a **non-obvious Hybrid AI architecture** where on-device AI delivers life-safety resilience at 0 bars and Cloud Gemini delivers cross-sector systemic intelligence on reconnect—showing the exact **Local-vs-Cloud Escalation Diff** in real time.
- Achieving ~99% photo bandwidth reduction locally in-browser before any cloud call.

### What's next for FieldPulse Hybrid
- Background Sync API (`ServiceWorker`) for automatic zero-touch reconciliation when a field tablet exits a tunnel.
- Firestore real-time multi-crew command sync and native Android/iOS companion builds using Firebase AI Logic mobile SDKs.
