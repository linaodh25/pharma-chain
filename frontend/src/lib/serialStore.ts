import { buildTreeFromLeaves } from "./merkle";
import { serialLeaf } from "./batch";

/**
 * Off-chain serial store (Website spec, section 6). Serials are never stored on-chain, only their
 * Merkle root, so proofs must come from somewhere:
 *   1. the QR on each box carries its own proof (always works, no server needed);
 *   2. the manufacturer's browser keeps the full list it published (labels can be printed again);
 *   3. a public proof file per batch, /serials/<batchId>.json = { batchId, root, leaves },
 *      lets anyone check a serial typed by hand. It holds only hashes, not the serial numbers.
 * A wrong or tampered file cannot make a fake box pass: the root is checked against the chain.
 */
export interface SerialList {
  batchId: string;
  root: string;
  serials: string[];
  savedAt: number;
}

export interface ProofFile {
  batchId: string;
  root: string;
  leaves: string[];
}

const key = (batchId: string) => `pc-serials:${batchId.toLowerCase()}`;

export function saveSerialList(list: SerialList) {
  try {
    localStorage.setItem(key(list.batchId), JSON.stringify(list));
  } catch {
    /* storage full or blocked: labels can still be downloaded now */
  }
}

export function loadSerialList(batchId: string): SerialList | undefined {
  try {
    const raw = localStorage.getItem(key(batchId));
    return raw ? (JSON.parse(raw) as SerialList) : undefined;
  } catch {
    return undefined;
  }
}

async function loadProofFile(batchId: string): Promise<ProofFile | undefined> {
  const local = loadSerialList(batchId);
  if (local) return { batchId, root: local.root, leaves: local.serials.map((s) => serialLeaf(batchId, s)) };
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}serials/${batchId.toLowerCase()}.json`);
    if (!res.ok) return undefined;
    const file = (await res.json()) as ProofFile;
    return Array.isArray(file.leaves) && typeof file.root === "string" ? file : undefined;
  } catch {
    return undefined; // no file published, or the dev server answered with the HTML page
  }
}

/**
 * Proof for a serial typed by hand. `undefined` = no list available for this batch;
 * `null` = the list exists and this serial is not in it (box not recognised).
 */
export async function findProof(batchId: string, serial: string, onchainRoot: string): Promise<string[] | null | undefined> {
  const file = await loadProofFile(batchId);
  if (!file || file.root.toLowerCase() !== onchainRoot.toLowerCase()) return undefined;
  return buildTreeFromLeaves(file.leaves).proofForLeaf(serialLeaf(batchId, serial)) ?? null;
}

export function proofFileFor(list: SerialList): ProofFile {
  return { batchId: list.batchId, root: list.root, leaves: list.serials.map((s) => serialLeaf(list.batchId, s)) };
}
