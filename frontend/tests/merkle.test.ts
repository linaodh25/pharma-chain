// @vitest-environment node
import { describe, expect, it } from "vitest";
// The helpers the contract tests use (merkletreejs, sortPairs): the website must give the same values.
import * as shared from "../../test/helpers/shared";
import { computeBatchId, serialLeaf } from "../src/lib/batch";
import { buildSerialsTree, decodeProof, encodeProof } from "../src/lib/merkle";

const manufacturer = "0x7a3f1c9e5b2d4a6f8e0c1b3d5f7a9c2e4b6d8f01";

describe("ids and leaves match test/helpers/shared.ts", () => {
  it("computeBatchId", () => {
    for (const n of ["B-001", "AMX-2611-04", "lot with spaces", "é-ünïcode"]) expect(computeBatchId(manufacturer, n)).toBe(shared.computeBatchId(manufacturer, n));
  });
  it("serialLeaf (double hash)", () => {
    const id = computeBatchId(manufacturer, "B-001");
    for (const s of ["1", "B-001-000017", "x".repeat(64)]) expect(serialLeaf(id, s)).toBe(shared.serialLeaf(id, s));
  });
});

describe("Merkle tree matches merkletreejs { sortPairs: true }", () => {
  const id = computeBatchId(manufacturer, "B-001");
  for (const n of [1, 2, 3, 4, 5, 7, 8, 9, 16, 17, 31, 64, 100, 257]) {
    it(`${n} serials: same root and same proof for every serial`, () => {
      const serials = Array.from({ length: n }, (_, i) => `B-001-${String(i + 1).padStart(6, "0")}`);
      const mine = buildSerialsTree(id, serials);
      const ref = shared.buildSerialsTree(id, serials);
      expect(mine.root).toBe(ref.root);
      for (const s of serials) expect(mine.proofFor(s)).toEqual(ref.proofFor(s));
    });
  }
  it("unknown serial has no proof", () => {
    expect(buildSerialsTree(id, ["a", "b"]).proofFor("c")).toBeUndefined();
  });
  it("proof survives the QR encoding", () => {
    const t = buildSerialsTree(id, Array.from({ length: 50 }, (_, i) => `S${i}`));
    const p = t.proofFor("S7")!;
    expect(decodeProof(encodeProof(p))).toEqual(p);
  });
});
