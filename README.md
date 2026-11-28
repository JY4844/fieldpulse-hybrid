# FieldPulse Hybrid — Offline-First Field Triage & Speculative Cloud Reconciliation

Built for **#BuildHybridAI 2026** (Devpost / Firebase).

**FieldPulse Hybrid** solves a critical operational gap for utility, disaster-response, and infrastructure field engineers working in cellular dead zones (substations, underground tunnels, remote arrays): **instant on-device incident triage when offline, followed by bandwidth-aware cross-sector Cloud Gemini reconciliation the moment connectivity returns.**

## Why Hybrid AI Is Indispensable Here

1. **Layer 1 — Instant On-Device Triage (`InferenceMode.ONLY_ON_DEVICE` / `PREFER_ON_DEVICE`)**:
   - Uses **Firebase AI Logic (`firebase/ai`)** with `getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })` and Chrome Built-in AI (**Gemini Nano**) to run sub-second structured severity triage (`P1–P4`), safety checklists, and PPE/equipment manifests with **0 KB of cloud traffic** while offline.
   - Persists compact structured deltas in browser **IndexedDB** (`fieldpulse-hybrid-db`) so queued reports survive page reloads in Airplane Mode.
2. **Layer 2 — Speculative Cloud Reconciliation (`InferenceMode.ONLY_IN_CLOUD` + Firebase App Check)**:
   - On reconnect (`Offline → Online`), flushes only the compact structured JSON deltas to **Cloud Gemini (`gemini-2.5-flash`)** protected by **Firebase App Check (`initializeAppCheck` + `getToken`)**.
   - Performs **cross-sector root-cause synthesis** that no isolated offline report could detect alone—for example, correlating a Sector B `-18 PSI` glycol cooling drop with a Sector A `94°C` transformer thermal spike into a **P1-CRITICAL cascading thermal-runaway alert**, complete with an interactive **Facility Sector Map (SVG)** and **Local-vs-Cloud Severity Diff** badges.
3. **Judge-Ready Interactive Features**:
   - **Live Network Simulator (`Offline Dead Zone` / `2G Spotty` / `Online 4G/Wi-Fi`)** + real `navigator.onLine` detection.
   - **One-Click Multi-Sector Cascade Demo**: Load realistic substation + cooling + tunnel incidents offline, inspect 0-byte local triage, then switch online and run Cloud Reconciliation.
   - **Web Speech API Voice Dictation** for hands-free field capture.
   - **ICS-214 / OSHA Dispatch Packet Export (Markdown & JSON)**.

## Quick Start

```bash
npm install
cp .env.local.example .env.local
# Add your Firebase Web App config + App Check site key (or keep debug token enabled)
npm run dev
```

Open `http://localhost:3000` in Chrome 138+ (with Gemini Nano enabled for on-device inference). Works out-of-the-box in zero-config mode for immediate evaluation.

## License

Licensed under the [Apache-2.0 License](./LICENSE).
