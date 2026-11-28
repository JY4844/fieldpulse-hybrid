import { type FieldIncident, type SystemicSynthesis } from "./offlineStore";

export interface AirGapBundle {
  format: "FIELDPULSE_AIRGAP_V2";
  algorithm: "AES-256-GCM";
  kdf: "PBKDF2-SHA256-600K";
  createdAt: string;
  sha256Integrity: string;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  incidentCount: number;
}

const GENESIS_HASH = "GENESIS-0000000000000000";

function bytesToB64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, i + CHUNK);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function b64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Canonical JSON hash covering ALL security-critical incident fields (prevents silent severity/action tampering).
 */
export async function computeIncidentRecordHash(params: {
  id: string;
  sequence: number;
  timestamp: string;
  scale: string;
  sector: string;
  classification: string;
  title: string;
  rawNotes: string;
  severity: string;
  category: string;
  immediateActions: string[];
  photoFileName?: string;
  photoSha256?: string;
  prevHash: string;
}): Promise<string> {
  const canonical = JSON.stringify({
    prevHash: params.prevHash,
    id: params.id,
    sequence: params.sequence,
    timestamp: params.timestamp,
    scale: params.scale,
    sector: params.sector,
    classification: params.classification,
    title: params.title,
    rawNotes: params.rawNotes,
    severity: params.severity,
    category: params.category,
    immediateActions: params.immediateActions,
    photoFileName: params.photoFileName || null,
    photoSha256: params.photoSha256 || null,
  });
  return sha256Hex(canonical);
}

export async function verifyAuditLedgerChain(
  incidents: FieldIncident[]
): Promise<{ valid: boolean; checked: number; brokenId?: string; reason?: string }> {
  const chronological = [...incidents].sort((a, b) => (a.sequence || 0) - (b.sequence || 0));
  let expectedPrev = GENESIS_HASH;
  for (const inc of chronological) {
    if (inc.prevHash !== expectedPrev) {
      return {
        valid: false,
        checked: chronological.length,
        brokenId: inc.id,
        reason: "prevHash link mismatch (deleted or reordered record)",
      };
    }
    if (inc.photo?.previewDataUrl && inc.photo.photoSha256) {
      const b64 = inc.photo.previewDataUrl.split(",")[1] || "";
      const actualPhotoHash = await sha256Hex(b64);
      if (actualPhotoHash !== inc.photo.photoSha256) {
        return {
          valid: false,
          checked: chronological.length,
          brokenId: inc.id,
          reason: "photo pixel SHA-256 mismatch (attached image altered)",
        };
      }
    }
    const recomputed = await computeIncidentRecordHash({
      id: inc.id,
      sequence: inc.sequence || 0,
      timestamp: inc.timestamp,
      scale: inc.scale || "national",
      sector: inc.sector,
      classification: inc.classification || "UNCLASSIFIED_FOUO",
      title: inc.title,
      rawNotes: inc.rawNotes,
      severity: inc.localTriage.severity,
      category: inc.localTriage.category,
      immediateActions: inc.localTriage.immediateActions,
      photoFileName: inc.photo?.fileName,
      photoSha256: inc.photo?.photoSha256,
      prevHash: inc.prevHash,
    });
    if (recomputed !== inc.recordHash) {
      return {
        valid: false,
        checked: chronological.length,
        brokenId: inc.id,
        reason: "recordHash mismatch (text, severity, classification, photo, or checklist altered)",
      };
    }
    expectedPrev = inc.recordHash;
  }
  return { valid: true, checked: chronological.length };
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt.buffer as ArrayBuffer,
      iterations: 600_000,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Strips sensitive operational & personal PII tokens locally before ANY cloud inference call.
 */
export function sanitizeForCloudZeroTrust(text: string): {
  sanitized: string;
  redactedCount: number;
} {
  let count = 0;
  const rules: Array<[RegExp, string]> = [
    [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[REDACTED_IP]"],
    [/\b(?:AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{16,}|ghp_[0-9A-Za-z]{20,}|AKIA[0-9A-Z]{16})\b/g, "[REDACTED_SECRET]"],
    [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, "[REDACTED_JWT]"],
    [/\b(?:BADGE|OP|EMP|MRN|MED)[-#]?\d{3,10}\b/gi, "[REDACTED_ID]"],
    [/\b\d{3}-\d{2}-\d{4}\b/g, "[REDACTED_SSN]"],
    [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]"],
    [/\b(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{2,4}\)?[-.\s]?)\d{3,4}[-.\s]?\d{4}\b/g, "[REDACTED_PHONE]"],
    [/\b\d{1,5}\s+[A-Za-z0-9.'-]{2,24}(?:\s+[A-Za-z0-9.'-]{2,20}){0,2}\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Ln|Lane|Dr|Drive|Ct|Way)\b/gi, "[REDACTED_ADDRESS]"],
    [/\b-?\d{1,2}\.\d{3,},\s*-?\d{1,3}\.\d{3,}\b/g, "[REDACTED_GPS]"],
  ];
  let out = text;
  for (const [re, rep] of rules) {
    out = out.replace(re, () => {
      count++;
      return rep;
    });
  }
  return { sanitized: out, redactedCount: count };
}

function buildAad(header: {
  format: string;
  algorithm: string;
  kdf: string;
  createdAt: string;
  incidentCount: number;
}): ArrayBuffer {
  const bytes = new TextEncoder().encode(JSON.stringify(header));
  return bytes.buffer as ArrayBuffer;
}

export async function createEncryptedAirGapBundle(
  incidents: FieldIncident[],
  synthesis: SystemicSynthesis | null,
  passphrase: string
): Promise<AirGapBundle> {
  if (passphrase.trim().length < 8) {
    throw new Error("Passphrase must be at least 8 characters for AES-256-GCM encryption.");
  }
  const plaintext = JSON.stringify({
    exportedAt: new Date().toISOString(),
    incidents,
    synthesis,
  });
  const createdAt = new Date().toISOString();
  const header = {
    format: "FIELDPULSE_AIRGAP_V2" as const,
    algorithm: "AES-256-GCM" as const,
    kdf: "PBKDF2-SHA256-600K" as const,
    createdAt,
    incidentCount: incidents.length,
  };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const encrypted = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv.buffer as ArrayBuffer,
      additionalData: buildAad(header),
    },
    key,
    new TextEncoder().encode(plaintext)
  );
  const ciphertextB64 = bytesToB64(new Uint8Array(encrypted));
  const saltB64 = bytesToB64(salt);
  const ivB64 = bytesToB64(iv);
  const sha256Integrity = await sha256Hex(
    JSON.stringify({ ...header, saltB64, ivB64, ciphertextB64 })
  );

  return {
    ...header,
    sha256Integrity,
    saltB64,
    ivB64,
    ciphertextB64,
  };
}

export async function decryptAndVerifyAirGapBundle(
  rawJson: string,
  passphrase: string
): Promise<{
  incidents: FieldIncident[];
  synthesis: SystemicSynthesis | null;
  verifiedHash: string;
  ledgerValid: boolean;
}> {
  let bundle: AirGapBundle;
  try {
    bundle = JSON.parse(rawJson) as AirGapBundle;
  } catch {
    throw new Error("Corrupted JSON file.");
  }
  if (bundle.format !== "FIELDPULSE_AIRGAP_V2") {
    throw new Error("Unsupported air-gap bundle format.");
  }
  const header = {
    format: bundle.format,
    algorithm: bundle.algorithm,
    kdf: bundle.kdf,
    createdAt: bundle.createdAt,
    incidentCount: bundle.incidentCount,
  };
  const expected = await sha256Hex(
    JSON.stringify({
      ...header,
      saltB64: bundle.saltB64,
      ivB64: bundle.ivB64,
      ciphertextB64: bundle.ciphertextB64,
    })
  );
  if (expected !== bundle.sha256Integrity) {
    throw new Error("TAMPER DETECTED: Outer SHA-256 integrity mismatch!");
  }
  const salt = b64ToBytes(bundle.saltB64);
  const iv = b64ToBytes(bundle.ivB64);
  const cipher = b64ToBytes(bundle.ciphertextB64);
  const key = await deriveAesKey(passphrase, salt);
  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: iv.buffer as ArrayBuffer,
        additionalData: buildAad(header),
      },
      key,
      cipher.buffer as ArrayBuffer
    );
  } catch {
    throw new Error("DECRYPTION FAILED: Wrong passphrase or AES-GCM auth-tag mismatch.");
  }

  const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as {
    incidents: FieldIncident[];
    synthesis: SystemicSynthesis | null;
  };
  const incidents = parsed.incidents || [];
  const chainCheck = await verifyAuditLedgerChain(incidents);
  if (!chainCheck.valid) {
    throw new Error(
      `INNER LEDGER TAMPERED at ${chainCheck.brokenId}: ${chainCheck.reason}`
    );
  }
  return {
    incidents,
    synthesis: parsed.synthesis || null,
    verifiedHash: expected,
    ledgerValid: chainCheck.valid,
  };
}
