import { type FieldIncident, type SystemicSynthesis } from "./offlineStore";

export interface AirGapBundle {
  format: "FIELDPULSE_AIRGAP_V1";
  algorithm: "AES-256-GCM";
  kdf: "PBKDF2-SHA256-100K";
  createdAt: string;
  sha256Integrity: string;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  incidentCount: number;
}

function bytesToB64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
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

export async function computeIncidentRecordHash(params: {
  id: string;
  timestamp: string;
  sector: string;
  classification: string;
  title: string;
  rawNotes: string;
  prevHash: string;
}): Promise<string> {
  return sha256Hex(
    `${params.prevHash}|${params.id}|${params.timestamp}|${params.sector}|${params.classification}|${params.title}|${params.rawNotes}`
  );
}

export async function verifyAuditLedgerChain(
  incidents: FieldIncident[]
): Promise<{ valid: boolean; checked: number; brokenId?: string }> {
  // Incidents are stored newest-first; verify oldest -> newest
  const chronological = [...incidents].reverse();
  let expectedPrev = "GENESIS-0000000000000000";
  for (const inc of chronological) {
    if (inc.prevHash !== expectedPrev) {
      return { valid: false, checked: chronological.length, brokenId: inc.id };
    }
    const recomputed = await computeIncidentRecordHash({
      id: inc.id,
      timestamp: inc.timestamp,
      sector: inc.sector,
      classification: inc.classification || "UNCLASSIFIED_FOUO",
      title: inc.title,
      rawNotes: inc.rawNotes,
      prevHash: inc.prevHash,
    });
    if (recomputed !== inc.recordHash) {
      return { valid: false, checked: chronological.length, brokenId: inc.id };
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
      iterations: 100_000,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Strips sensitive operational identifiers (IPs, credentials, badge IDs, coordinates)
 * locally before any optional cloud reconciliation payload leaves the device.
 */
export function sanitizeForCloudZeroTrust(text: string): {
  sanitized: string;
  redactedCount: number;
} {
  let count = 0;
  const rules: Array<[RegExp, string]> = [
    [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[REDACTED_IP]"],
    [/\b(?:AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{16,}|ghp_[0-9A-Za-z]{20,})\b/g, "[REDACTED_SECRET]"],
    [/\b(?:BADGE|OP|EMP)[-#]?\d{3,8}\b/gi, "[REDACTED_OPERATOR_ID]"],
    [/\b-?\d{1,2}\.\d{4,},\s*-?\d{1,3}\.\d{4,}\b/g, "[REDACTED_GPS]"],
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

export async function createEncryptedAirGapBundle(
  incidents: FieldIncident[],
  synthesis: SystemicSynthesis | null,
  passphrase: string
): Promise<AirGapBundle> {
  const plaintext = JSON.stringify({
    exportedAt: new Date().toISOString(),
    incidents,
    synthesis,
  });
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    new TextEncoder().encode(plaintext)
  );
  const ciphertextB64 = bytesToB64(new Uint8Array(encrypted));
  const sha256Integrity = await sha256Hex(`${bytesToB64(salt)}:${bytesToB64(iv)}:${ciphertextB64}`);

  return {
    format: "FIELDPULSE_AIRGAP_V1",
    algorithm: "AES-256-GCM",
    kdf: "PBKDF2-SHA256-100K",
    createdAt: new Date().toISOString(),
    sha256Integrity,
    saltB64: bytesToB64(salt),
    ivB64: bytesToB64(iv),
    ciphertextB64,
    incidentCount: incidents.length,
  };
}

export async function decryptAndVerifyAirGapBundle(
  rawJson: string,
  passphrase: string
): Promise<{
  incidents: FieldIncident[];
  synthesis: SystemicSynthesis | null;
  verifiedHash: string;
}> {
  const bundle = JSON.parse(rawJson) as AirGapBundle;
  if (bundle.format !== "FIELDPULSE_AIRGAP_V1") {
    throw new Error("Unsupported bundle format.");
  }
  const expected = await sha256Hex(
    `${bundle.saltB64}:${bundle.ivB64}:${bundle.ciphertextB64}`
  );
  if (expected !== bundle.sha256Integrity) {
    throw new Error("TAMPER DETECTED: SHA-256 integrity mismatch!");
  }
  const salt = b64ToBytes(bundle.saltB64);
  const iv = b64ToBytes(bundle.ivB64);
  const cipher = b64ToBytes(bundle.ciphertextB64);
  const key = await deriveAesKey(passphrase, salt);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    cipher.buffer as ArrayBuffer
  );
  const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as {
    incidents: FieldIncident[];
    synthesis: SystemicSynthesis | null;
  };
  return {
    incidents: parsed.incidents || [],
    synthesis: parsed.synthesis || null,
    verifiedHash: expected,
  };
}
