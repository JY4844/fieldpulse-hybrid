"use client";

import React, { useEffect, useMemo, useState } from "react";
import { probeAppCheckStatus, type AppCheckTelemetry } from "@/lib/firebase";
import {
  detectChromeNanoAvailability,
  reconcileQueueInCloud,
  runFourModeBenchmark,
  triageIncidentHybrid,
  type ModeBenchmarkRow,
} from "@/lib/hybridTriage";
import {
  loadIncidents,
  saveAllIncidents,
  type ClassificationLevel,
  type FieldIncident,
  type NetworkProfile,
  type RoutingPolicy,
  type SectorId,
  type Severity,
  type SystemicSynthesis,
} from "@/lib/offlineStore";
import { INCIDENT_PRESETS, SECTORS } from "@/lib/presets";
import {
  analyzeUploadedFieldPhoto,
  generateSampleThermalImage,
  type LocalImageTelemetry,
} from "@/lib/thermalVision";
import {
  computeIncidentRecordHash,
  createEncryptedAirGapBundle,
  decryptAndVerifyAirGapBundle,
  verifyAuditLedgerChain,
} from "@/lib/airgapCrypto";

function severityColor(sev: Severity): string {
  switch (sev) {
    case "P1-CRITICAL":
      return "#fb7185";
    case "P2-HIGH":
      return "#fbbf24";
    case "P3-MEDIUM":
      return "#22d3ee";
    default:
      return "#94a3b8";
  }
}

function severityPillClass(sev: Severity): string {
  switch (sev) {
    case "P1-CRITICAL":
      return "pill crit";
    case "P2-HIGH":
      return "pill warn";
    case "P3-MEDIUM":
      return "pill info";
    default:
      return "pill";
  }
}

export default function FieldPulsePage() {
  const [network, setNetwork] = useState<NetworkProfile>("offline");
  const [realOnline, setRealOnline] = useState<boolean>(true);
  const [policy, setPolicy] = useState<RoutingPolicy>("adaptive");
  const [classification, setClassification] =
    useState<ClassificationLevel>("UNCLASSIFIED_FOUO");
  const [sector, setSector] = useState<SectorId>("A");
  const [title, setTitle] = useState<string>(INCIDENT_PRESETS[0].title);
  const [notes, setNotes] = useState<string>(INCIDENT_PRESETS[0].notes);
  const [attachedPhoto, setAttachedPhoto] = useState<LocalImageTelemetry | null>(null);

  const [incidents, setIncidents] = useState<FieldIncident[]>([]);
  const [synthesis, setSynthesis] = useState<SystemicSynthesis | null>(null);
  const [benchRows, setBenchRows] = useState<ModeBenchmarkRow[] | null>(null);
  const [isTriaging, setIsTriaging] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [airGapPin, setAirGapPin] = useState<string>("FIELD-OPS-2026");
  const [airGapStatus, setAirGapStatus] = useState<string>(
    "Ready: AES-256-GCM + SHA-256 tamper-evident offline bundle (0-internet handoff)."
  );

  const [nanoStatus, setNanoStatus] = useState<string>("Probing Chrome Gemini Nano...");
  const [appCheck, setAppCheck] = useState<AppCheckTelemetry>({
    initialized: false,
    provider: "Not Configured",
    tokenIssued: false,
    tokenPreview: null,
    expiresAt: null,
    note: "Probing Firebase App Check...",
  });

  useEffect(() => {
    setRealOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => setRealOnline(true);
    const onOffline = () => {
      setRealOnline(false);
      setNetwork("offline");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    void loadIncidents().then((loaded) => setIncidents(loaded));
    void detectChromeNanoAvailability().then((res) => setNanoStatus(res.status));
    void probeAppCheckStatus().then((res) => setAppCheck(res));

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const persist = (next: FieldIncident[]) => {
    setIncidents(next);
    void saveAllIncidents(next);
  };

  const queuedCount = useMemo(
    () => incidents.filter((i) => i.syncStatus === "queued_offline").length,
    [incidents]
  );

  const telemetry = useMemo(() => {
    const localCalls = incidents.length;
    const avgLatency =
      localCalls > 0
        ? Math.round(
            incidents.reduce((s, i) => s + i.localTriage.latencyMs, 0) / localCalls
          )
        : 0;
    const rawBytesSavedOffline = incidents.reduce((sum, i) => {
      const textSaved =
        i.localTriage.cloudBytesSent === 0
          ? new Blob([i.title + i.rawNotes]).size * 3
          : 0;
      const photoSaved = i.photo
        ? Math.max(0, i.photo.originalBytes - i.photo.compressedBytes)
        : 0;
      return sum + textSaved + photoSaved;
    }, 0);
    const cloudUpgrades = incidents.filter((i) => i.cloudUpgrade?.changed).length;
    return { localCalls, avgLatency, rawBytesSavedOffline, cloudUpgrades };
  }, [incidents]);

  const handleLogIncident = async () => {
    if (!title.trim() || !notes.trim() || isTriaging) return;
    setIsTriaging(true);
    try {
      const effectiveNetwork: NetworkProfile = realOnline ? network : "offline";
      const effectivePolicy: RoutingPolicy =
        classification === "RESTRICTED_AIRGAP" ? "force_local" : policy;
      const triage = await triageIncidentHybrid({
        sector,
        title: title.trim(),
        rawNotes: notes.trim(),
        network: effectiveNetwork,
        policy: effectivePolicy,
        photo: attachedPhoto,
      });
      const id = `INC-${Date.now().toString(36).toUpperCase().slice(-5)}`;
      const timestamp = new Date().toISOString();
      const prevHash = incidents[0]?.recordHash || "GENESIS-0000000000000000";
      const recordHash = await computeIncidentRecordHash({
        id,
        timestamp,
        sector,
        classification,
        title: title.trim(),
        rawNotes: notes.trim(),
        prevHash,
      });
      const newIncident: FieldIncident = {
        id,
        timestamp,
        sector,
        title: title.trim(),
        rawNotes: notes.trim(),
        classification,
        prevHash,
        recordHash,
        networkAtCapture: effectiveNetwork,
        localTriage: triage,
        checkedActions: triage.immediateActions.map(() => false),
        syncStatus:
          classification === "RESTRICTED_AIRGAP"
            ? "airgap_locked"
            : triage.inferenceSource === "FIREBASE_HYBRID_CLOUD"
            ? "synced_cloud"
            : "queued_offline",
        photo: attachedPhoto
          ? {
              fileName: attachedPhoto.fileName,
              originalBytes: attachedPhoto.originalBytes,
              compressedBytes: attachedPhoto.compressedBytes,
              bandwidthSavedPct: attachedPhoto.bandwidthSavedPct,
              hotspotPct: attachedPhoto.hotspotPct,
              estimatedPeakTempC: attachedPhoto.estimatedPeakTempC,
              previewDataUrl: attachedPhoto.previewDataUrl,
            }
          : undefined,
      };
      persist([newIncident, ...incidents]);
      setAttachedPhoto(null);
    } finally {
      setIsTriaging(false);
    }
  };

  const handleRunCascadeDemo = async () => {
    setIsTriaging(true);
    setNetwork("offline");
    setSynthesis(null);
    try {
      const demoPresets = INCIDENT_PRESETS.slice(0, 3);
      const subPhoto = await generateSampleThermalImage("substation");
      const flangePhoto = await generateSampleThermalImage("flange");
      const createdChronological: FieldIncident[] = [];
      let prevHash = "GENESIS-0000000000000000";
      for (let idx = 0; idx < demoPresets.length; idx++) {
        const p = demoPresets[idx];
        const photo = idx === 0 ? subPhoto : idx === 1 ? flangePhoto : null;
        const cls: ClassificationLevel = "UNCLASSIFIED_FOUO";
        const triage = await triageIncidentHybrid({
          sector: p.sector,
          title: p.title,
          rawNotes: p.notes,
          network: "offline",
          policy: "adaptive",
          photo,
        });
        const id = `INC-${p.sector}${Math.floor(100 + Math.random() * 899)}`;
        const timestamp = new Date(Date.now() + idx * 1000).toISOString();
        const recordHash = await computeIncidentRecordHash({
          id,
          timestamp,
          sector: p.sector,
          classification: cls,
          title: p.title,
          rawNotes: p.notes,
          prevHash,
        });
        createdChronological.push({
          id,
          timestamp,
          sector: p.sector,
          title: p.title,
          rawNotes: p.notes,
          classification: cls,
          prevHash,
          recordHash,
          networkAtCapture: "offline",
          localTriage: triage,
          checkedActions: triage.immediateActions.map(() => false),
          syncStatus: "queued_offline",
          photo: photo
            ? {
                fileName: photo.fileName,
                originalBytes: photo.originalBytes,
                compressedBytes: photo.compressedBytes,
                bandwidthSavedPct: photo.bandwidthSavedPct,
                hotspotPct: photo.hotspotPct,
                estimatedPeakTempC: photo.estimatedPeakTempC,
                previewDataUrl: photo.previewDataUrl,
              }
            : undefined,
        });
        prevHash = recordHash;
      }
      persist([...createdChronological].reverse());
    } finally {
      setIsTriaging(false);
    }
  };

  const handleCloudReconcile = async () => {
    if (incidents.length === 0 || isReconciling) return;
    setIsReconciling(true);
    setNetwork("online");
    try {
      const { synthesis: syn, upgradesById } = await reconcileQueueInCloud(incidents);
      const updated = incidents.map((inc) =>
        inc.classification === "RESTRICTED_AIRGAP"
          ? { ...inc, syncStatus: "airgap_locked" as const }
          : {
              ...inc,
              syncStatus: "synced_cloud" as const,
              cloudUpgrade: upgradesById[inc.id] || inc.cloudUpgrade,
            }
      );
      persist(updated);
      setSynthesis(syn);
    } finally {
      setIsReconciling(false);
    }
  };

  const handleVerifyLedger = async () => {
    if (incidents.length === 0) return;
    const res = await verifyAuditLedgerChain(incidents);
    setAirGapStatus(
      res.valid
        ? `CHAIN-OF-CUSTODY VERIFIED: All ${res.checked} SHA-256 hash-chained records intact (0 tampering).`
        : `TAMPER ALERT: Hash chain broken at ${res.brokenId}!`
    );
  };

  const handleEmergencyZeroize = () => {
    persist([]);
    setSynthesis(null);
    setBenchRows(null);
    setAttachedPhoto(null);
    setAirGapPin("");
    setAirGapStatus(
      "EMERGENCY ZEROIZE EXECUTED: IndexedDB, localStorage, cached FLIR frames & PIN wiped from terminal."
    );
  };

  const handleRunFourModeBench = async () => {
    setIsBenchmarking(true);
    try {
      const rows = await runFourModeBenchmark({
        sector,
        title: title.trim() || INCIDENT_PRESETS[0].title,
        rawNotes: notes.trim() || INCIDENT_PRESETS[0].notes,
        network,
        photo: attachedPhoto,
      });
      setBenchRows(rows);
    } finally {
      setIsBenchmarking(false);
    }
  };

  const toggleAction = (incId: string, idx: number) => {
    const next = incidents.map((inc) => {
      if (inc.id !== incId) return inc;
      const checked = [...inc.checkedActions];
      checked[idx] = !checked[idx];
      return { ...inc, checkedActions: checked };
    });
    persist(next);
  };

  const handleVoiceDictation = () => {
    if (typeof window === "undefined") return;
    const SpeechRec =
      (
        window as unknown as {
          SpeechRecognition?: new () => SpeechRecognitionLike;
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }
      ).SpeechRecognition ||
      (
        window as unknown as {
          webkitSpeechRecognition?: new () => SpeechRecognitionLike;
        }
      ).webkitSpeechRecognition;
    if (!SpeechRec) {
      setNotes((prev) =>
        `${prev}\n[Voice API unavailable in this browser — type or pick a field preset above.]`
      );
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.interimResults = false;
    setIsListening(true);
    rec.onresult = (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const transcript = ev.results[0]?.[0]?.transcript || "";
      if (transcript) {
        setNotes((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onend = () => setIsListening(false);
    rec.onerror = () => setIsListening(false);
    rec.start();
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await analyzeUploadedFieldPhoto(file);
      setAttachedPhoto(res);
    } catch {
      // ignore invalid image
    }
  };

  const handleExportAirGap = async () => {
    if (incidents.length === 0 || !airGapPin.trim()) return;
    try {
      const bundle = await createEncryptedAirGapBundle(
        incidents,
        synthesis,
        airGapPin.trim()
      );
      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fieldpulse-airgap-${Date.now().toString(36)}.enc.json`;
      a.click();
      URL.revokeObjectURL(url);
      setAirGapStatus(
        `Exported AES-256-GCM bundle (${bundle.incidentCount} logs) · SHA-256: ${bundle.sha256Integrity.slice(0, 16)}... (Transfer via USB / AirDrop / LAN with zero internet)`
      );
    } catch (err) {
      setAirGapStatus(
        `Encryption failed: ${err instanceof Error ? err.message : "Web Crypto error"}`
      );
    }
  };

  const handleImportAirGap = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await decryptAndVerifyAirGapBundle(text, airGapPin.trim());
      persist(res.incidents);
      if (res.synthesis) setSynthesis(res.synthesis);
      setAirGapStatus(
        `VERIFIED & DECRYPTED (${res.incidents.length} logs) · SHA-256 OK: ${res.verifiedHash.slice(0, 16)}... (No tampering detected)`
      );
    } catch (err) {
      setAirGapStatus(
        `BLOCKED: ${err instanceof Error ? err.message : "Wrong PIN or tampered file"}`
      );
    }
  };

  const exportReport = (fmt: "md" | "json") => {
    const payload =
      fmt === "json"
        ? JSON.stringify(
            { exportedAt: new Date().toISOString(), synthesis, incidents, benchRows },
            null,
            2
          )
        : [
            `# FieldPulse Hybrid — ICS-214 Dispatch Report`,
            `Exported: ${new Date().toISOString()}`,
            `App Check: ${appCheck.provider} (${appCheck.tokenIssued ? "Verified" : "Zero-Config Local"})`,
            "",
            synthesis
              ? `## Cloud Systemic Synthesis (${synthesis.overallSiteRisk})\n**${synthesis.headline}**\n\n${synthesis.rootCauseHypothesis}\n\n### Dispatch Order\n${synthesis.dispatchOrder.join("\n")}\n`
              : `## Status\nOffline queue (${queuedCount} pending cloud reconciliation).\n`,
            `## Field Incidents (${incidents.length})`,
            ...incidents.map(
              (i) =>
                `- **${i.id} [Sector ${i.sector}] ${i.title}** — Local: ${i.localTriage.severity} (${i.localTriage.confidence}%)${
                  i.photo
                    ? ` · Photo: ${i.photo.fileName} (${i.photo.bandwidthSavedPct}% BW saved, est ${i.photo.estimatedPeakTempC}°C)`
                    : ""
                }${
                  i.cloudUpgrade
                    ? ` → Cloud: ${i.cloudUpgrade.revisedSeverity} (${i.cloudUpgrade.revisedConfidence}%) | ${i.cloudUpgrade.deltaSummary}`
                    : " (Queued Offline)"
                }`
            ),
          ].join("\n");

    const blob = new Blob([payload], {
      type: fmt === "json" ? "application/json" : "text/markdown",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fieldpulse-ics214-${Date.now().toString(36)}.${fmt}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const step1Done = incidents.length > 0;
  const step2Done = Boolean(synthesis);
  const step3Done = Boolean(benchRows);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">FP</div>
          <div>
            <h1>FieldPulse Hybrid</h1>
            <p>
              Offline-First Field Triage &amp; Speculative Cloud Reconciliation · Firebase AI Logic + App Check
            </p>
          </div>
        </div>

        <div className="controls-row">
          <div className="segmented" role="group" aria-label="Network Profile Simulator">
            <button
              className={network === "offline" ? "active-offline" : ""}
              onClick={() => setNetwork("offline")}
            >
              Offline (Dead Zone)
            </button>
            <button
              className={network === "2g" ? "active-2g" : ""}
              onClick={() => setNetwork("2g")}
            >
              2G Spotty
            </button>
            <button
              className={network === "online" ? "active-online" : ""}
              onClick={() => setNetwork("online")}
            >
              Online (4G / Wi-Fi)
            </button>
          </div>

          <span className={appCheck.tokenIssued ? "pill ok" : "pill info"}>
            App Check: {appCheck.provider}
          </span>

          <button
            className="btn btn-cloud"
            disabled={incidents.length === 0 || isReconciling}
            onClick={handleCloudReconcile}
          >
            {isReconciling
              ? "Reconciling in Cloud..."
              : `Reconnect & Cloud Reconcile (${queuedCount} queued)`}
          </button>
        </div>
      </header>

      <div className="walkthrough-bar">
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <strong style={{ color: "#67e8f9" }}>Judge 3-Step Walkthrough:</strong>
          <span className={`step-chip ${step1Done ? "done" : ""}`}>
            {step1Done ? "✓" : "1."} Load 3 Offline Incidents + FLIR Photos (0 KB Cloud)
          </span>
          <span className={`step-chip ${step2Done ? "done" : ""}`}>
            {step2Done ? "✓" : "2."} Reconnect &amp; Discover Hidden Cascade in Cloud
          </span>
          <span className={`step-chip ${step3Done ? "done" : ""}`}>
            {step3Done ? "✓" : "3."} Run 4-Mode Hybrid Routing Benchmark
          </span>
        </div>
        <button
          className="btn btn-primary"
          style={{ padding: "5px 11px", fontSize: 11.5 }}
          onClick={handleRunCascadeDemo}
          disabled={isTriaging}
        >
          Start Step 1 Demo
        </button>
      </div>

      <section className="telemetry-strip">
        <div className="stat-card">
          <div className="stat-label">Active Link</div>
          <div
            className="stat-value"
            style={{
              color:
                network === "offline"
                  ? "#fb7185"
                  : network === "2g"
                  ? "#fbbf24"
                  : "#34d399",
            }}
          >
            {network === "offline" ? "0 BARS" : network === "2g" ? "2G EDGE" : "4G / WI-FI"}
          </div>
          <div className="stat-sub">Browser: {realOnline ? "navigator.onLine" : "Offline"}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">IndexedDB Outbox</div>
          <div className="stat-value" style={{ color: queuedCount > 0 ? "#fbbf24" : "#34d399" }}>
            {queuedCount} Pending
          </div>
          <div className="stat-sub">{incidents.length} persisted offline logs</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Avg Local Triage</div>
          <div className="stat-value" style={{ color: "#22d3ee" }}>
            {telemetry.avgLatency} ms
          </div>
          <div className="stat-sub">{nanoStatus.slice(0, 34)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Cloud Escalations</div>
          <div
            className="stat-value"
            style={{ color: telemetry.cloudUpgrades > 0 ? "#fb7185" : "#818cf8" }}
          >
            {telemetry.cloudUpgrades} Upgraded
          </div>
          <div className="stat-sub">Cross-sector severity diffs</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Bandwidth Saved</div>
          <div className="stat-value" style={{ color: "#34d399" }}>
            {telemetry.rawBytesSavedOffline > 1024 * 1024
              ? `${(telemetry.rawBytesSavedOffline / 1024 / 1024).toFixed(2)} MB`
              : `${(telemetry.rawBytesSavedOffline / 1024).toFixed(1)} KB`}
          </div>
          <div className="stat-sub">Local triage + FLIR edge compression</div>
        </div>
      </section>

      <main className="main-grid">
        {/* LEFT COLUMN: FIELD CAPTURE */}
        <section className="panel">
          <div className="panel-title">
            <span>1. Field Incident Capture</span>
            <button
              className="btn"
              style={{ padding: "4px 9px", fontSize: 11.5 }}
              onClick={handleRunCascadeDemo}
              disabled={isTriaging}
            >
              Load 3-Sector Demo
            </button>
          </div>

          <div className="preset-grid">
            {INCIDENT_PRESETS.map((p) => (
              <button
                key={p.id}
                className="preset-btn"
                onClick={() => {
                  setSector(p.sector);
                  setTitle(p.title);
                  setNotes(p.notes);
                }}
              >
                [{p.sector}] {p.label}
              </button>
            ))}
          </div>

          <label className="field-label">Facility Sector (or click Sector Map)</label>
          <select
            className="select"
            value={sector}
            onChange={(e) => setSector(e.target.value as SectorId)}
          >
            {(Object.keys(SECTORS) as SectorId[]).map((sid) => (
              <option key={sid} value={sid}>
                {SECTORS[sid].name} — {SECTORS[sid].subtitle}
              </option>
            ))}
          </select>

          <label className="field-label">Incident Headline</label>
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Transformer T-2 Thermal Spike"
          />

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 5,
            }}
          >
            <label className="field-label" style={{ marginBottom: 0 }}>
              Field Observations / Sensor Readings
            </label>
            <button
              className="btn"
              style={{ padding: "3px 8px", fontSize: 11 }}
              onClick={handleVoiceDictation}
            >
              {isListening ? "Listening..." : "Voice Dictate"}
            </button>
          </div>
          <textarea
            className="textarea"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Describe temperature, pressure, odors, alarms..."
          />

          <div style={{ marginBottom: 10 }}>
            <div className="field-label">Multimodal Field Photo (Local Edge Compression)</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
              <button
                className="preset-btn"
                onClick={() => void generateSampleThermalImage("substation").then(setAttachedPhoto)}
              >
                + Sample FLIR (T-2 94°C)
              </button>
              <button
                className="preset-btn"
                onClick={() => void generateSampleThermalImage("flange").then(setAttachedPhoto)}
              >
                + Sample FLIR (Flange B-04)
              </button>
              <label className="preset-btn" style={{ cursor: "pointer" }}>
                + Upload Photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  style={{ display: "none" }}
                />
              </label>
            </div>
            {attachedPhoto && (
              <div className="photo-preview-box">
                <img src={attachedPhoto.previewDataUrl} alt={attachedPhoto.fileName} />
                <div style={{ fontSize: 11, flex: 1 }}>
                  <div style={{ fontWeight: 700, color: "#e6eefc" }}>{attachedPhoto.fileName}</div>
                  <div style={{ color: "#6ee7b7" }}>
                    Edge Compressed: {(attachedPhoto.compressedBytes / 1024).toFixed(1)} KB (Saved{" "}
                    {attachedPhoto.bandwidthSavedPct}%)
                  </div>
                  <div style={{ color: "#fcd34d" }}>
                    Local Hotspot: {attachedPhoto.hotspotPct}% · Est Peak{" "}
                    {attachedPhoto.estimatedPeakTempC}°C
                  </div>
                </div>
                <button
                  className="btn"
                  style={{ padding: "3px 7px", fontSize: 10 }}
                  onClick={() => setAttachedPhoto(null)}
                >
                  ×
                </button>
              </div>
            )}
          </div>

          <label className="field-label">Security Classification (MAC Egress Policy)</label>
          <select
            className="select"
            value={classification}
            onChange={(e) => setClassification(e.target.value as ClassificationLevel)}
          >
            <option value="UNCLASSIFIED_FOUO">
              UNCLASSIFIED // FOUO (Sanitized Cloud Sync Allowed)
            </option>
            <option value="RESTRICTED_AIRGAP">
              RESTRICTED — AIR-GAP ONLY (Hard-Blocked from Cloud)
            </option>
          </select>

          <label className="field-label">Firebase AI Logic Routing Policy</label>
          <select
            className="select"
            value={policy}
            onChange={(e) => setPolicy(e.target.value as RoutingPolicy)}
          >
            <option value="adaptive">Auto (Connectivity-Adaptive: On-Device First)</option>
            <option value="force_local">ONLY_ON_DEVICE (Strict Zero-Cloud)</option>
            <option value="force_cloud">ONLY_IN_CLOUD (Requires Online + App Check)</option>
          </select>

          <button
            className="btn btn-primary"
            style={{ width: "100%", padding: "11px 14px" }}
            disabled={isTriaging}
            onClick={handleLogIncident}
          >
            {isTriaging
              ? "Running On-Device Hybrid Triage..."
              : network === "offline"
              ? "Triage Locally (0 KB Cloud) & Queue"
              : "Log & Run Hybrid Triage"}
          </button>

          {incidents.length > 0 && (
            <button
              className="btn"
              style={{ width: "100%", marginTop: 8, fontSize: 11.5 }}
              onClick={() => {
                persist([]);
                setSynthesis(null);
              }}
            >
              Clear Field Log &amp; Reset Outbox
            </button>
          )}
        </section>

        {/* CENTER COLUMN: FACILITY MAP & TRIAGE STREAM */}
        <section className="panel">
          <div className="panel-title">
            <span>2. Interactive Facility Sector Map &amp; Triage Stream</span>
            <span className="pill">{incidents.length} Logged</span>
          </div>

          <div className="map-box">
            <svg viewBox="0 0 440 285" style={{ width: "100%", height: "auto", display: "block" }}>
              {(Object.keys(SECTORS) as SectorId[]).map((sid) => {
                const s = SECTORS[sid];
                const sectorIncidents = incidents.filter((i) => i.sector === sid);
                const topSev =
                  sectorIncidents[0]?.cloudUpgrade?.revisedSeverity ||
                  sectorIncidents[0]?.localTriage.severity;
                const boxX = sid === "A" || sid === "C" ? 16 : 226;
                const boxY = sid === "A" || sid === "B" ? 16 : 150;
                const isSelected = sector === sid;
                return (
                  <g
                    key={sid}
                    onClick={() => setSector(sid)}
                    style={{ cursor: "pointer" }}
                  >
                    <rect
                      x={boxX}
                      y={boxY}
                      width={198}
                      height={118}
                      rx={10}
                      fill={isSelected ? "#13213e" : "#0e172a"}
                      stroke={topSev ? severityColor(topSev) : isSelected ? "#22d3ee" : "#22304f"}
                      strokeWidth={topSev || isSelected ? 2 : 1}
                    />
                    <text x={boxX + 12} y={boxY + 22} fill="#e6eefc" fontSize="12" fontWeight="700">
                      {s.name}: {s.subtitle}
                    </text>
                    <text x={boxX + 12} y={boxY + 38} fill="#8ea1c2" fontSize="10">
                      {sectorIncidents.length} active report(s) {isSelected ? "· Selected" : ""}
                    </text>
                    {sectorIncidents.slice(0, 3).map((inc, idx) => {
                      const sev = inc.cloudUpgrade?.revisedSeverity || inc.localTriage.severity;
                      return (
                        <g
                          key={inc.id}
                          transform={`translate(${boxX + 32 + idx * 52}, ${boxY + 78})`}
                        >
                          <circle r={13} fill={severityColor(sev)} opacity={0.22} />
                          <circle r={6} fill={severityColor(sev)} />
                          <text
                            y={23}
                            textAnchor="middle"
                            fill="#cbd5e1"
                            fontSize="9"
                            fontWeight="600"
                          >
                            {sev.slice(0, 2)}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                );
              })}

              {synthesis?.correlatedPairs.map((pair, idx) => {
                const from = SECTORS[pair.fromSector];
                const to = SECTORS[pair.toSector];
                const midX = (from.x + to.x) / 2;
                const midY = (from.y + to.y) / 2 - 22;
                return (
                  <g key={idx}>
                    <path
                      d={`M ${from.x} ${from.y} Q ${midX} ${midY} ${to.x} ${to.y}`}
                      fill="none"
                      stroke={severityColor(pair.severity)}
                      strokeWidth={2.5}
                      strokeDasharray="6 4"
                    />
                    <rect
                      x={midX - 78}
                      y={midY - 12}
                      width={156}
                      height={18}
                      rx={6}
                      fill="#090f1d"
                      stroke={severityColor(pair.severity)}
                    />
                    <text
                      x={midX}
                      y={midY}
                      textAnchor="middle"
                      fill="#fda4af"
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      {pair.linkLabel.slice(0, 27)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {incidents.length === 0 ? (
            <div
              style={{
                textAlign: "center",
                padding: "28px 16px",
                color: "#8ea1c2",
                fontSize: 13,
              }}
            >
              No field reports yet. Click <strong>Start Step 1 Demo</strong> above to load 3
              multi-sector offline incidents with FLIR thermal images (0 KB cloud traffic), then
              click <strong>Reconnect &amp; Cloud Reconcile</strong> to see Cloud Gemini uncover the
              hidden cascade.
            </div>
          ) : (
            incidents.map((inc) => {
              const effectiveSev =
                inc.cloudUpgrade?.revisedSeverity || inc.localTriage.severity;
              return (
                <article
                  key={inc.id}
                  className={`incident-card ${inc.cloudUpgrade?.changed ? "upgraded" : ""}`}
                >
                  <div className="incident-header">
                    <div>
                      <div className="incident-title">
                        [{inc.id}] {inc.title}
                      </div>
                      <div className="incident-meta">
                        Sector {inc.sector} ({SECTORS[inc.sector].subtitle}) · Captured:{" "}
                        {inc.networkAtCapture.toUpperCase()} · {inc.localTriage.latencyMs}ms ·{" "}
                        {inc.localTriage.cloudBytesSent === 0
                          ? "0 KB Cloud"
                          : `${inc.localTriage.cloudBytesSent} B Cloud`}
                      </div>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        gap: 6,
                        flexWrap: "wrap",
                        justifyContent: "flex-end",
                      }}
                    >
                      <span className={severityPillClass(effectiveSev)}>{effectiveSev}</span>
                      <span
                        className={
                          inc.syncStatus === "airgap_locked"
                            ? "pill crit"
                            : inc.syncStatus === "synced_cloud"
                            ? "pill ok"
                            : "pill warn"
                        }
                      >
                        {inc.syncStatus === "airgap_locked"
                          ? "AIR-GAP LOCKED"
                          : inc.syncStatus === "synced_cloud"
                          ? "Cloud Reconciled"
                          : "Queued Offline"}
                      </span>
                    </div>
                  </div>

                  {inc.photo && (
                    <div className="photo-preview-box" style={{ marginTop: 6 }}>
                      <img src={inc.photo.previewDataUrl} alt={inc.photo.fileName} />
                      <div style={{ fontSize: 11 }}>
                        <div style={{ fontWeight: 700, color: "#e6eefc" }}>
                          {inc.photo.fileName} (Local Canvas Edge Analysis)
                        </div>
                        <div style={{ color: "#6ee7b7" }}>
                          Delta: {(inc.photo.compressedBytes / 1024).toFixed(1)} KB vs{" "}
                          {(inc.photo.originalBytes / 1024 / 1024).toFixed(2)} MB raw (
                          {inc.photo.bandwidthSavedPct}% saved)
                        </div>
                        <div style={{ color: "#fcd34d" }}>
                          Hotspot ROI: {inc.photo.hotspotPct}% · Est Peak{" "}
                          {inc.photo.estimatedPeakTempC}°C
                        </div>
                      </div>
                    </div>
                  )}

                  <p style={{ fontSize: 12.5, color: "#cbd5e1" }}>{inc.localTriage.summary}</p>
                  <div style={{ fontSize: 11, color: "#67e8f9", marginTop: 4 }}>
                    Engine: {inc.localTriage.engineLabel} · Local Confidence:{" "}
                    {inc.localTriage.confidence}%
                  </div>

                  <ul className="checklist">
                    {inc.localTriage.immediateActions.map((act, idx) => (
                      <li key={idx}>
                        <input
                          type="checkbox"
                          checked={Boolean(inc.checkedActions[idx])}
                          onChange={() => toggleAction(inc.id, idx)}
                        />
                        <span
                          style={{
                            textDecoration: inc.checkedActions[idx] ? "line-through" : "none",
                            opacity: inc.checkedActions[idx] ? 0.6 : 1,
                          }}
                        >
                          {act}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div className="tag-row">
                    {inc.localTriage.equipmentNeeded.map((eq) => (
                      <span key={eq} className="tag">
                        {eq}
                      </span>
                    ))}
                  </div>

                  {inc.cloudUpgrade && (
                    <div className={`diff-box ${inc.cloudUpgrade.changed ? "escalated" : ""}`}>
                      <strong>
                        {inc.cloudUpgrade.changed
                          ? `CLOUD ESCALATION DIFF: ${inc.localTriage.severity} (${inc.localTriage.confidence}%) → ${inc.cloudUpgrade.revisedSeverity} (${inc.cloudUpgrade.revisedConfidence}%)`
                          : `CLOUD VERIFIED: ${inc.cloudUpgrade.revisedSeverity} (${inc.cloudUpgrade.revisedConfidence}%)`}
                      </strong>
                      <p style={{ marginTop: 4 }}>{inc.cloudUpgrade.deltaSummary}</p>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>
                        Compliance Ref: {inc.cloudUpgrade.oshaOrIcsRef}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>

        {/* RIGHT COLUMN: CLOUD SYNTHESIS, 4-MODE BENCHMARK & TELEMETRY */}
        <section className="panel">
          <div className="panel-title">
            <span>3. Cloud Synthesis &amp; 4-Mode Lab</span>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                className="btn"
                style={{ padding: "4px 8px", fontSize: 11 }}
                disabled={incidents.length === 0}
                onClick={() => exportReport("md")}
              >
                Export MD
              </button>
              <button
                className="btn"
                style={{ padding: "4px 8px", fontSize: 11 }}
                disabled={incidents.length === 0}
                onClick={() => exportReport("json")}
              >
                Export JSON
              </button>
            </div>
          </div>

          {synthesis ? (
            <>
              <div
                className={`synthesis-banner ${
                  synthesis.overallSiteRisk === "P1-CRITICAL" ? "" : "safe"
                }`}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    color: "#fda4af",
                  }}
                >
                  OVERALL SITE RISK: {synthesis.overallSiteRisk}
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, marginTop: 4 }}>
                  {synthesis.headline}
                </div>
                <p style={{ fontSize: 12, marginTop: 6, color: "#e2e8f0" }}>
                  {synthesis.rootCauseHypothesis}
                </p>
              </div>

              <div style={{ marginBottom: 12 }}>
                <div className="field-label">Recommended Crew Dispatch Order</div>
                <div className="code-block">{synthesis.dispatchOrder.join("\n")}</div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <div className="field-label">ICS-214 Compliance Summary</div>
                <div className="code-block">
                  {synthesis.ics214Summary}
                  {"\n"}Compact Delta Uploaded: {(synthesis.payloadBytes / 1024).toFixed(2)} KB ·{" "}
                  {synthesis.latencyMs}ms
                  {"\n"}Engine: {synthesis.engineLabel}
                </div>
              </div>
            </>
          ) : (
            <div className="code-block" style={{ marginBottom: 14, color: "#94a3b8" }}>
              Awaiting Cloud Reconciliation.{"\n\n"}
              1. Click &quot;Start Step 1 Demo&quot; while Offline (Dead Zone).{"\n"}
              2. Observe 0 KB cloud traffic, local FLIR hotspot detection, &amp; IndexedDB outbox.
              {"\n"}
              3. Click &quot;Reconnect &amp; Cloud Reconcile&quot; to fuse compact deltas via
              Firebase AI Logic (Gemini 2.5 Flash + App Check) and uncover hidden cross-sector
              cascades.
            </div>
          )}

          {/* 4-MODE HYBRID ROUTING BENCHMARK */}
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 6,
              }}
            >
              <span className="field-label" style={{ marginBottom: 0 }}>
                Firebase AI Logic 4-Mode Benchmark ({network.toUpperCase()})
              </span>
              <button
                className="btn"
                style={{ padding: "4px 9px", fontSize: 11 }}
                disabled={isBenchmarking}
                onClick={handleRunFourModeBench}
              >
                {isBenchmarking ? "Running..." : "Run 4-Mode Benchmark"}
              </button>
            </div>
            {benchRows ? (
              <table className="bench-table">
                <thead>
                  <tr>
                    <th>InferenceMode</th>
                    <th>Path</th>
                    <th>Latency</th>
                    <th>Cloud</th>
                  </tr>
                </thead>
                <tbody>
                  {benchRows.map((r) => (
                    <tr key={r.mode}>
                      <td style={{ fontFamily: "monospace", color: "#67e8f9" }}>{r.mode}</td>
                      <td>{r.status.replace("EXECUTED_", "")}</td>
                      <td>{r.latencyMs > 0 ? `${r.latencyMs}ms` : "—"}</td>
                      <td>
                        {r.cloudBytesSent === 0
                          ? "0 KB"
                          : `${(r.cloudBytesSent / 1024).toFixed(1)} KB`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div style={{ fontSize: 11.5, color: "#8ea1c2" }}>
                Compare ONLY_ON_DEVICE, PREFER_ON_DEVICE, PREFER_IN_CLOUD, and ONLY_IN_CLOUD live
                under the active network profile.
              </div>
            )}
          </div>

          <div style={{ marginBottom: 14 }}>
            <div className="field-label">
              Air-Gap Offline File Handoff &amp; Anti-Hacker Defense (AES-256-GCM)
            </div>
            <input
              className="input"
              type="password"
              value={airGapPin}
              onChange={(e) => setAirGapPin(e.target.value)}
              placeholder="Field Team Passphrase / PIN"
              style={{ marginBottom: 7 }}
            />
            <div style={{ display: "flex", gap: 6, marginBottom: 7 }}>
              <button
                className="btn"
                style={{ flex: 1, fontSize: 11 }}
                disabled={incidents.length === 0 || !airGapPin.trim()}
                onClick={handleExportAirGap}
              >
                Export Encrypted (.enc.json)
              </button>
              <label
                className="btn"
                style={{ flex: 1, fontSize: 11, textAlign: "center", cursor: "pointer" }}
              >
                Import &amp; Verify Offline
                <input
                  type="file"
                  accept=".json"
                  onChange={handleImportAirGap}
                  style={{ display: "none" }}
                />
              </label>
            </div>
            <div style={{ display: "flex", gap: 6, marginBottom: 7 }}>
              <button
                className="btn"
                style={{ flex: 1, fontSize: 11 }}
                disabled={incidents.length === 0}
                onClick={handleVerifyLedger}
              >
                Verify SHA-256 Chain
              </button>
              <button
                className="btn"
                style={{
                  flex: 1,
                  fontSize: 11,
                  borderColor: "rgba(251, 113, 133, 0.55)",
                  color: "#fda4af",
                }}
                onClick={handleEmergencyZeroize}
              >
                Emergency Zeroize
              </button>
            </div>
            <div className="code-block" style={{ fontSize: 10.5, color: "#6ee7b7" }}>
              {airGapStatus}
              {"\n"}Zero-Trust Cloud Sync: IPs, secrets, operator IDs &amp; GPS auto-redacted before
              any Cloud Gemini call + Firebase App Check anti-spoofing attestation.
            </div>
          </div>

          <div className="field-label">Firebase App Check &amp; Hybrid SDK Telemetry</div>
          <div className="code-block">
            {`Provider: ${appCheck.provider}\nToken Attested: ${
              appCheck.tokenIssued ? `YES (${appCheck.tokenPreview})` : "Zero-Config Local Mode"
            }\nChrome Nano: ${nanoStatus}\nNote: ${appCheck.note}`}
          </div>
        </section>
      </main>
    </div>
  );
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
}
