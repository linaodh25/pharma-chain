import { ethers } from "ethers";
import { MerkleTree } from "merkletreejs";

// Role ids: identical to keccak256("ROLE") in Shared.sol
export const REGULATOR    = ethers.id("REGULATOR");
export const MANUFACTURER = ethers.id("MANUFACTURER");
export const DISTRIBUTOR  = ethers.id("DISTRIBUTOR");
export const PHARMACY     = ethers.id("PHARMACY");

// batchId = keccak256(abi.encode(manufacturer, batchNumber))
export function computeBatchId(manufacturer: string, batchNumber: string): string {
  return ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["address", "string"],
      [manufacturer, batchNumber]
    )
  );
}

// leaf = keccak256(bytes.concat(keccak256(abi.encode(batchId, serial))))
export function serialLeaf(batchId: string, serial: string): string {
  const inner = ethers.keccak256(
    ethers.AbiCoder.defaultAbiCoder().encode(
      ["bytes32", "string"],
      [batchId, serial]
    )
  );
  return ethers.keccak256(inner);
}

const hashFn = (d: Buffer) => Buffer.from(ethers.getBytes(ethers.keccak256(d)));

// Build a tree for a batch. sortPairs matches OpenZeppelin MerkleProof.
export function buildSerialsTree(batchId: string, serials: string[]) {
  const leaves = serials.map((s) => serialLeaf(batchId, s));
  const tree = new MerkleTree(leaves, hashFn, { sortPairs: true });
  return {
    tree,
    root: tree.getHexRoot(),
    proofFor: (serial: string) => tree.getHexProof(serialLeaf(batchId, serial)),
  };
}
