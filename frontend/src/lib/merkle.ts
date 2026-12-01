import { concat, decodeBase64, encodeBase64, getBytes, hexlify, keccak256 } from "ethers";
import { serialLeaf } from "./batch";

/**
 * Merkle tree of the serial numbers of one batch, built in the browser.
 *
 * It must give exactly the same root and proofs as buildSerialsTree() in test/helpers/shared.ts
 * (merkletreejs with { sortPairs: true }), because the contract checks proofs with
 * OpenZeppelin MerkleProof.verify:
 *   - leaves are serialLeaf(batchId, serial), in the order given (not sorted);
 *   - a parent is keccak256 of its two children, smaller one first (sortPairs);
 *   - an odd node at the end of a level moves up unchanged (no duplication).
 * Compared against merkletreejs (roots and proofs, 1 to 300 serials); keep these rules as they are.
 */
export interface SerialTree {
  root: string;
  leaves: string[];
  proofFor(serial: string): string[] | undefined;
}

const hashPair = (a: string, b: string) => keccak256(concat(a.toLowerCase() < b.toLowerCase() ? [a, b] : [b, a]));

export function buildTreeFromLeaves(leaves: string[]): Omit<SerialTree, "proofFor"> & { proofForLeaf(leaf: string): string[] | undefined } {
  if (!leaves.length) throw new Error("No serials");
  const layers: string[][] = [leaves.map((l) => l.toLowerCase())];
  while (layers.at(-1)!.length > 1) {
    const level = layers.at(-1)!;
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? hashPair(level[i], level[i + 1]) : level[i]);
    layers.push(next);
  }
  const index = new Map(layers[0].map((l, i) => [l, i]));
  return {
    root: layers.at(-1)![0],
    leaves: layers[0],
    proofForLeaf(leaf) {
      let i = index.get(leaf.toLowerCase());
      if (i === undefined) return undefined;
      const proof: string[] = [];
      for (const level of layers.slice(0, -1)) {
        const sibling = i ^ 1;
        if (sibling < level.length) proof.push(level[sibling]);
        i >>= 1;
      }
      return proof;
    },
  };
}

export function buildSerialsTree(batchId: string, serials: string[]): SerialTree {
  const t = buildTreeFromLeaves(serials.map((s) => serialLeaf(batchId, s)));
  return { root: t.root, leaves: t.leaves, proofFor: (s) => t.proofForLeaf(serialLeaf(batchId, s)) };
}

/** Same check as OpenZeppelin MerkleProof.verify, to self-test proofs before printing labels. */
export function verifyProof(root: string, leaf: string, proof: string[]): boolean {
  return proof.reduce((h, p) => hashPair(h, p), leaf.toLowerCase()) === root.toLowerCase();
}

/** Proofs travel in the QR link as one base64url string (32 bytes per hash) to keep the code small. */
export function encodeProof(proof: string[]): string {
  if (!proof.length) return "";
  return encodeBase64(concat(proof)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeProof(text: string): string[] | undefined {
  if (!text) return [];
  try {
    const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = getBytes(decodeBase64(b64 + "=".repeat((4 - (b64.length % 4)) % 4)));
    if (bytes.length % 32) return undefined;
    return Array.from({ length: bytes.length / 32 }, (_, i) => hexlify(bytes.slice(i * 32, i * 32 + 32)));
  } catch {
    return undefined;
  }
}
