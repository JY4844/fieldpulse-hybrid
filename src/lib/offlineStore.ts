export type Severity = "P1-CRITICAL" | "P2-HIGH" | "P3-MEDIUM" | "P4-LOW";
export type SectorId = "A" | "B" | "C" | "D";
export type NetworkProfile = "offline" | "2g" | "online";
export type RoutingPolicy = "adaptive" | "force_local" | "prefer_cloud" | "force_cloud";
export type ClassificationLevel = "UNCLASSIFIED_FOUO" | "RESTRICTED_AIRGAP";
export type MissionScale = "personal" | "national";

export interface LocalTriageResult {
  severity: Severity;
  category:
    | "Electrical"
    | "Thermal"
    | "Structural"
    | "Hazmat"
    | "Comms"
    | "Medical"
    | "Utility"
    | "Evacuation";
  confidence: number;
  summary: string;
  immediateActions: string[];
  equipmentNeeded: string[];
  requiresCloudEscalation: boolean;
  escalationReason: string;
  engineLabel: string;
  inferenceSource:
    | "ON_DEVICE_NANO"
    | "FIREBASE_HYBRID_LOCAL"
    | "FIREBASE_HYBRID_CLOUD"
    | "ON_DEVICE_FALLBACK"
    | "BLOCKED_OFFLINE";
  latencyMs: number;
  cloudBytesSent: number;
  redactedBeforeCloud: number;
}

export interface CloudUpgrade {
  revisedSeverity: Severity;
  revisedConfidence: number;
  changed: boolean;
  deltaSummary: string;
  correlatedWithIds: string[];
  oshaOrIcsRef: string;
  reconciledAt: string;
}

export interface AttachedPhotoSummary {
  fileName: string;
  originalBytes: number;
  compressedBytes: number;
  bandwidthSavedPct: number;
  hotspotPct: number;
  estimatedPeakTempC: number;
  photoSha256: string;
  previewDataUrl: string;
}

export interface FieldIncident {
  id: string;
  sequence: number;
  timestamp: string;
  scale: MissionScale;
  sector: SectorId;
  title: string;
  rawNotes: string;
  classification: ClassificationLevel;
  prevHash: string;
  recordHash: string;
  networkAtCapture: NetworkProfile;
  localTriage: LocalTriageResult;
  checkedActions: boolean[];
  syncStatus: "queued_offline" | "synced_cloud" | "airgap_locked";
  photo?: AttachedPhotoSummary;
  cloudUpgrade?: CloudUpgrade;
}

export interface SystemicSynthesis {
  id: string;
  generatedAt: string;
  scale: MissionScale;
  engineLabel: string;
  isSimulated: boolean;
  latencyMs: number;
  payloadBytes: number;
  redactedTokenCount: number;
  excludedAirGapCount: number;
  overallSiteRisk: Severity;
  headline: string;
  rootCauseHypothesis: string;
  correlatedPairs: Array<{
    fromSector: SectorId;
    toSector: SectorId;
    fromId: string;
    toId: string;
    linkLabel: string;
    severity: Severity;
  }>;
  dispatchOrder: string[];
  ics214Summary: string;
}

const DB_NAME = "fieldpulse-hybrid-db";
const STORE_NAME = "incidents";
const LS_KEY = "fieldpulse-hybrid-incidents-v2";

function openDB(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function sortNewestFirst(items: FieldIncident[]): FieldIncident[] {
  return [...items].sort((a, b) => {
    const seqDiff = (b.sequence || 0) - (a.sequence || 0);
    return seqDiff !== 0 ? seqDiff : b.timestamp.localeCompare(a.timestamp);
  });
}

export async function loadIncidents(): Promise<FieldIncident[]> {
  const db = await openDB();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const items = (req.result as FieldIncident[]) || [];
          db.close();
          resolve(sortNewestFirst(items));
        };
        req.onerror = () => {
          db.close();
          resolve([]);
        };
      } catch {
        db.close();
        resolve([]);
      }
    });
  }
  try {
    const raw = window.localStorage.getItem(LS_KEY);
    return raw ? sortNewestFirst(JSON.parse(raw) as FieldIncident[]) : [];
  } catch {
    return [];
  }
}

export async function saveAllIncidents(incidents: FieldIncident[]): Promise<void> {
  // Store lightweight metadata copy in localStorage (strip large photo previews to avoid 5MB quota overflow)
  try {
    const compact = incidents.map((inc) => ({
      ...inc,
      photo: inc.photo ? { ...inc.photo, previewDataUrl: "" } : undefined,
    }));
    window.localStorage.setItem(LS_KEY, JSON.stringify(compact));
  } catch {
    // ignore storage quota errors
  }
  const db = await openDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const item of incidents) {
        store.put(item);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

/**
 * Cryptographic terminal wipe: removes localStorage key and deletes the entire IndexedDB database.
 */
export async function zeroizeAllStorage(): Promise<void> {
  try {
    window.localStorage.removeItem(LS_KEY);
    window.localStorage.removeItem("fieldpulse-hybrid-incidents-v1");
  } catch {
    // ignore
  }
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  await new Promise<void>((resolve) => {
    try {
      const req = window.indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}
