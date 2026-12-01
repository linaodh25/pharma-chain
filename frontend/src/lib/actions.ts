import { BrowserProvider, Contract, Interface } from "ethers";
import { computeBatchId } from "./batch";
import { deployed, SEPOLIA_CHAIN_ID } from "./chain";
import { DEMO_MANUFACTURER, demoRegisterBatch } from "./demo";
import { friendlyError } from "./errors";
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
