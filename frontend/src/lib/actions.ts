import { BrowserProvider, Contract, Interface } from "ethers";
import { computeBatchId } from "./batch";
import { deployed, SEPOLIA_CHAIN_ID } from "./chain";
import { DEMO_MANUFACTURER, demoRegisterBatch, demoSerialList, demoSetSerials } from "./demo";
import { friendlyError } from "./errors";
import { buildSerialsTree } from "./merkle";
import { loadSerialList, saveSerialList, type SerialList } from "./serialStore";
import type { RegisterInput } from "./types";

/** Write actions. Demo mode simulates them; with contracts.json they go through MetaMask. */
export const isDemo = !deployed;
export const demoIdentity = DEMO_MANUFACTURER;
export const explorerTx = deployed?.chainId === SEPOLIA_CHAIN_ID ? "https://sepolia.etherscan.io/tx/" : undefined;

const interfaces = deployed
  ? [new Interface(deployed.BatchRegistry.abi), new Interface(deployed.Custody.abi), new Interface(deployed.SerialsAndRecall.abi)]
  : [];
export const explainError = (e: unknown) => friendlyError(e, interfaces);

async function signerContract(name: "BatchRegistry" | "Custody" | "SerialsAndRecall") {
  if (!deployed || !window.ethereum) throw new Error("No wallet");
  const signer = await new BrowserProvider(window.ethereum).getSigner();
  return { contract: new Contract(deployed[name].address, deployed[name].abi, signer), signer };
}

/**
 * registerBatch(batchNumber, drugName, mfgDate, expDate). `onSent` fires once the wallet has
 * signed and the transaction is on its way (with its hash on a real network).
 */
export async function registerBatch(input: RegisterInput, onSent: (txHash?: string) => void): Promise<{ batchId: string; txHash?: string }> {
  if (isDemo) return demoRegisterBatch(input, onSent);

  const { contract: registry, signer } = await signerContract("BatchRegistry");
  const tx = await registry.registerBatch(input.batchNumber, input.drugName, input.manufactureDate, input.expiryDate);
  onSent(tx.hash);
  const receipt = await tx.wait();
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
export async function publishSerials(batchId: string, serials: string[], onSent: (txHash?: string) => void): Promise<{ root: string; txHash?: string }> {
  const { root } = buildSerialsTree(batchId, serials);
  saveSerialList({ batchId, root, serials, savedAt: Date.now() });
  if (isDemo) {
    await demoSetSerials(batchId, serials, onSent);
    return { root };
  }
  const { contract } = await signerContract("SerialsAndRecall");
  const tx = await contract.setSerialsRoot(batchId, root);
  onSent(tx.hash);
  await tx.wait();
  return { root, txHash: tx.hash };
}

/** The serial list behind a published root, if this browser has it (or the demo data). */
export function serialListFor(batchId: string, root: string): SerialList | undefined {
  const local = loadSerialList(batchId);
  if (local && local.root.toLowerCase() === root.toLowerCase()) return local;
  const demo = isDemo ? demoSerialList(batchId) : undefined;
  return demo ? { batchId, root, serials: demo, savedAt: 0 } : undefined;
}
