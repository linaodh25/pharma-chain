import { BrowserProvider, Contract, id, Interface } from "ethers";
import { computeBatchId } from "./batch";
import { deployed, SEPOLIA_CHAIN_ID } from "./chain";
import {
  DEMO_ACTOR,
  demoAcceptTransfer,
  demoCancelTransfer,
  demoGrantRole,
  demoInitiateTransfer,
  demoMarkSold,
  demoRecall,
  demoRegisterBatch,
  demoRevokeRole,
  demoSerialList,
  demoSetModule,
  demoSetSerials,
  demoUnrecall,
} from "./demo";
import { saveDirectoryEntry } from "./directory";
import { friendlyError } from "./errors";
import { dataChanged } from "./router";
import { buildSerialsTree } from "./merkle";
import { findProof, loadSerialList, saveSerialList, type SerialList } from "./serialStore";
import type { RegisterInput, RoleLabel } from "./types";

/** Write actions. Demo mode simulates them; with contracts.json they go through MetaMask. */
export const isDemo = !deployed;
/** The organisation the demo acts as (chosen in the account menu). */
export const demoIdentity = DEMO_ACTOR;
export const explorerTx = deployed?.chainId === SEPOLIA_CHAIN_ID ? "https://sepolia.etherscan.io/tx/" : undefined;
export const explorerAddress = deployed?.chainId === SEPOLIA_CHAIN_ID ? "https://sepolia.etherscan.io/address/" : undefined;

const interfaces = deployed
  ? [new Interface(deployed.BatchRegistry.abi), new Interface(deployed.Custody.abi), new Interface(deployed.SerialsAndRecall.abi)]
  : [];
export const explainError = (e: unknown) => friendlyError(e, interfaces);

type OnSent = (txHash?: string) => void;
type Result = Promise<{ txHash?: string }>;

async function signerContract(name: "BatchRegistry" | "Custody" | "SerialsAndRecall") {
  if (!deployed || !window.ethereum) throw new Error("No wallet");
  const signer = await new BrowserProvider(window.ethereum).getSigner();
  return { contract: new Contract(deployed[name].address, deployed[name].abi, signer), signer };
}

/** Sends one transaction and waits for it to be mined. */
async function send(name: "BatchRegistry" | "Custody" | "SerialsAndRecall", method: string, params: unknown[], onSent: OnSent): Result {
  const { contract } = await signerContract(name);
  const tx = await contract[method](...params);
  onSent(tx.hash);
  await tx.wait();
  dataChanged();
  return { txHash: tx.hash };
}

/**
 * registerBatch(batchNumber, drugName, mfgDate, expDate). `onSent` fires once the wallet has
 * signed and the transaction is on its way (with its hash on a real network).
 */
export async function registerBatch(input: RegisterInput, onSent: OnSent): Promise<{ batchId: string; txHash?: string }> {
  if (isDemo) return demoRegisterBatch(input, onSent);

  const { contract: registry, signer } = await signerContract("BatchRegistry");
  const tx = await registry.registerBatch(input.batchNumber, input.drugName, input.manufactureDate, input.expiryDate);
  onSent(tx.hash);
  const receipt = await tx.wait();
  dataChanged();
  for (const log of receipt?.logs ?? []) {
    try {
      const parsed = registry.interface.parseLog(log);
      if (parsed?.name === "BatchRegistered") return { batchId: parsed.args.batchId as string, txHash: tx.hash };
    } catch {
      /* log from another contract */
    }
  }
  return { batchId: computeBatchId(await signer.getAddress(), input.batchNumber), txHash: tx.hash };
}

/**
 * setSerialsRoot(batchId, root): publish the serial numbers of a batch as one Merkle root.
 * The list is saved off-chain first (this browser), so the labels can be printed again later.
 */
export async function publishSerials(batchId: string, serials: string[], onSent: OnSent): Promise<{ root: string; txHash?: string }> {
  const { root } = buildSerialsTree(batchId, serials);
  saveSerialList({ batchId, root, serials, savedAt: Date.now() });
  if (isDemo) {
    await demoSetSerials(batchId, serials, onSent);
    return { root };
  }
  return { root, ...(await send("SerialsAndRecall", "setSerialsRoot", [batchId, root], onSent)) };
}

/** The serial list behind a published root, if this browser has it (or the demo data). */
export function serialListFor(batchId: string, root: string): SerialList | undefined {
  const local = loadSerialList(batchId);
  if (local && local.root.toLowerCase() === root.toLowerCase()) return local;
  const demo = isDemo ? demoSerialList(batchId) : undefined;
  return demo ? { batchId, root, serials: demo, savedAt: 0 } : undefined;
}

/** recallBatch(batchId): batch manufacturer or regulator. Blocks the batch everywhere. */
export async function recallBatch(batchId: string, onSent: OnSent): Result {
  if (isDemo) return demoRecall(batchId, onSent).then(() => ({}));
  return send("SerialsAndRecall", "recallBatch", [batchId], onSent);
}

/** unrecallBatch(batchId): regulator only. */
export async function unrecallBatch(batchId: string, onSent: OnSent): Result {
  if (isDemo) return demoUnrecall(batchId, onSent).then(() => ({}));
  return send("SerialsAndRecall", "unrecallBatch", [batchId], onSent);
}

/** Custody.initiateTransfer(batchId, to): step 1 of the two-step handover. */
export async function initiateTransfer(batchId: string, to: string, onSent: OnSent): Result {
  if (isDemo) return demoInitiateTransfer(batchId, to, onSent).then(() => ({}));
  return send("Custody", "initiateTransfer", [batchId, to], onSent);
}

/** Custody.acceptTransfer(batchId): the receiver signs the delivery receipt; ownership changes now. */
export async function acceptTransfer(batchId: string, onSent: OnSent): Result {
  if (isDemo) return demoAcceptTransfer(batchId, onSent).then(() => ({}));
  return send("Custody", "acceptTransfer", [batchId], onSent);
}

/** Custody.cancelTransfer(batchId): the sender withdraws a pending transfer. */
export async function cancelTransfer(batchId: string, onSent: OnSent): Result {
  if (isDemo) return demoCancelTransfer(batchId, onSent).then(() => ({}));
  return send("Custody", "cancelTransfer", [batchId], onSent);
}

/**
 * The Merkle proof of one box: from its QR if scanned, otherwise from the off-chain serial store.
 * `null` = the serial is not in the batch list; `undefined` = no list available here.
 */
export async function proofFor(batchId: string, serial: string, root: string, scanned?: string[]): Promise<string[] | null | undefined> {
  if (scanned) return scanned;
  return findProof(batchId, serial, root);
}

/** SerialsAndRecall.markSold(batchId, serial, proof): the owning pharmacy records the sale of one box. */
export async function markSold(batchId: string, serial: string, proof: string[], onSent: OnSent): Result {
  if (isDemo) return demoMarkSold(batchId, serial, onSent).then(() => ({}));
  return send("SerialsAndRecall", "markSold", [batchId, serial, proof], onSent);
}

const roleHash = (role: RoleLabel) => id(role.toUpperCase());

/** AccessControl.grantRole(role, address) on BatchRegistry, then the name goes in the off-chain directory. */
export async function grantRole(role: RoleLabel, address: string, org: { name: string; city?: string }, onSent: OnSent): Result {
  if (isDemo) return demoGrantRole(role, address, org, onSent).then(() => ({}));
  const res = await send("BatchRegistry", "grantRole", [roleHash(role), address], onSent);
  saveDirectoryEntry({ address, name: org.name, city: org.city, role });
  return res;
}

/** AccessControl.revokeRole(role, address) on BatchRegistry. */
export async function revokeRole(role: RoleLabel, address: string, onSent: OnSent): Result {
  if (isDemo) return demoRevokeRole(role, address, onSent).then(() => ({}));
  return send("BatchRegistry", "revokeRole", [roleHash(role), address], onSent);
}

/** BatchRegistry.setModule(module, allowed): which contracts may change batch data. */
export async function setModule(module: string, allowed: boolean, onSent: OnSent): Result {
  if (isDemo) return demoSetModule(module, allowed, onSent).then(() => ({}));
  return send("BatchRegistry", "setModule", [module, allowed], onSent);
}
