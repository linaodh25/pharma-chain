import { AbiCoder, getAddress, isAddress, keccak256 } from "ethers";
import { decodeProof } from "./merkle";

const coder = AbiCoder.defaultAbiCoder();

/** batchId = keccak256(abi.encode(manufacturer, batchNumber)), same as test/helpers/shared.ts. */
export function computeBatchId(manufacturer: string, batchNumber: string): string {
  return keccak256(coder.encode(["address", "string"], [manufacturer, batchNumber]));
}

/** leaf = keccak256(keccak256(abi.encode(batchId, serial))), double hash, same as shared.ts. */
export function serialLeaf(batchId: string, serial: string): string {
  return keccak256(keccak256(coder.encode(["bytes32", "string"], [batchId, serial])));
}

export function isBatchId(value: string): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(value.trim());
}

export function normalizeAddress(value: string): string | null {
  const v = value.trim();
  return isAddress(v) ? getAddress(v) : null;
}

export function shortHex(value: string, head = 6, tail = 4): string {
  if (!value || value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function formatDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** What a QR code on a box can carry: the verify link or the compact JSON from the brief. */
export interface ScannedCode {
  batchId?: string;
  manufacturer?: string;
  batchNumber?: string;
  serial?: string;
  proof?: string[];
}

export function parseScannedCode(raw: string): ScannedCode | null {
  const text = raw.trim();
  if (!text) return null;

  if (text.startsWith("{")) {
    try {
      const j = JSON.parse(text) as { m?: string; b?: string; s?: string; p?: string[] };
      if (j.m && j.b) return { manufacturer: j.m, batchNumber: j.b, serial: j.s, proof: j.p };
    } catch {
      return null;
    }
    return null;
  }

  try {
    const url = new URL(text, window.location.origin);
    const b = url.searchParams.get("b");
    const s = url.searchParams.get("s") ?? undefined;
    const p = url.searchParams.get("p");
    const proof = p !== null && s ? decodeProof(p) : undefined;
    if (b && isBatchId(b)) return { batchId: b, serial: s, proof };
  } catch {
    /* not a URL */
  }
  return isBatchId(text) ? { batchId: text } : null;
}
