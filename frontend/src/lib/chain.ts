import { Contract, JsonRpcProvider, type InterfaceAbi } from "ethers";
import { computeBatchId, formatDate, serialLeaf, shortHex } from "./batch";
import type { BatchStatus, Organization, TraceLine, VerifyOutcome, VerifyRequest, VerifySource } from "./types";
import { VERIFY_RESULT } from "./types";

/**
 * Reads the deployed contracts. Enabled automatically once the blockchain team
 * delivers src/config/contracts.json (Frontend Brief, section 2):
 *   { chainId, BatchRegistry: { address, abi }, Custody: {...}, SerialsAndRecall: {...} }
 * Addresses are never hard-coded. Optional src/config/organizations.json maps
 * addresses to names for the manufacturer dropdown.
 */
interface Deployed {
  address: string;
  abi: InterfaceAbi;
}
export interface ContractsFile {
  chainId: number;
  BatchRegistry: Deployed;
  Custody: Deployed;
  SerialsAndRecall: Deployed;
}

const contractsFiles = import.meta.glob<ContractsFile>("../config/contracts.json", { eager: true, import: "default" });
const orgFiles = import.meta.glob<Organization[]>("../config/organizations.json", { eager: true, import: "default" });

export const deployed: ContractsFile | undefined = Object.values(contractsFiles)[0];
const organizations: Organization[] = Object.values(orgFiles)[0] ?? [];

export const SEPOLIA_CHAIN_ID = 11155111;

export function networkName(chainId: number): string {
  if (chainId === SEPOLIA_CHAIN_ID) return "Sepolia";
  if (chainId === 31337) return "Hardhat local";
  return `Chain ${chainId}`;
}

function defaultRpc(chainId: number): string {
  return chainId === 31337 ? "http://127.0.0.1:8545" : "https://ethereum-sepolia-rpc.publicnode.com";
}

export function createChainSource(cfg: ContractsFile): VerifySource {
  const provider = new JsonRpcProvider(import.meta.env.VITE_RPC_URL || defaultRpc(cfg.chainId), cfg.chainId);
  const registry = new Contract(cfg.BatchRegistry.address, cfg.BatchRegistry.abi, provider);
  const custody = new Contract(cfg.Custody.address, cfg.Custody.abi, provider);
  const serials = new Contract(cfg.SerialsAndRecall.address, cfg.SerialsAndRecall.abi, provider);

  return {
    mode: "chain",
    networkLabel: `${networkName(cfg.chainId)} · read-only`,
    manufacturers: organizations.filter((o) => o.role === "Manufacturer"),
    nameOf: (a) => organizations.find((o) => o.address.toLowerCase() === a.toLowerCase())?.name,

    async verify(req: VerifyRequest, onTrace: (l: TraceLine) => void): Promise<VerifyOutcome> {
      const batchId = req.batchId ?? computeBatchId(req.manufacturer!, req.batchNumber!.trim());
      onTrace({ call: req.batchId ? "batchId (from QR)" : "batchId = keccak256(abi.encode(manufacturer, batchNumber))", value: shortHex(batchId, 10, 6), tone: "neutral" });

      const status: BatchStatus = VERIFY_RESULT[Number(await registry.verifyBatch(batchId))];
      onTrace({ call: "registry.verifyBatch(batchId)", value: status, tone: status === "GENUINE" ? "good" : status === "EXPIRED" ? "warn" : "bad" });
      if (status === "NOT_FOUND") return { batchId, status };

      const b = await registry.getBatch(batchId);
      const batch = {
        batchNumber: b.batchNumber as string,
        drugName: b.drugName as string,
        manufactureDate: Number(b.manufactureDate),
        expiryDate: Number(b.expiryDate),
        manufacturer: b.manufacturer as string,
        currentOwner: b.currentOwner as string,
      };
      onTrace({ call: "registry.getBatch(batchId)", value: `"${batch.drugName}" · exp ${formatDate(batch.expiryDate)}`, tone: "neutral" });

      const history: string[] = [...(await custody.getCustodyHistory(batchId))];
      const holders = history.length ? history : [batch.manufacturer];
      onTrace({ call: "custody.getCustodyHistory(batchId)", value: `${holders.length} holder${holders.length > 1 ? "s" : ""}`, tone: "neutral" });

      const out: VerifyOutcome = { batchId, status, batch, custody: holders };
      const serial = req.serial?.trim();
      if (!serial) return out;
      out.serial = serial;

      const root: string = await serials.serialsRoot(batchId);
      if (/^0x0+$/.test(root)) {
        out.serialCheck = { state: "no-root" };
        onTrace({ call: "serials.serialsRoot(batchId)", value: "0x0 (not published)", tone: "warn" });
        return out;
      }
      if (!req.proof) {
        out.serialCheck = { state: "no-proof" };
        onTrace({ call: "serials.verifySerial(…)", value: "needs the proof from the box QR", tone: "warn" });
        return out;
      }

      const [valid, sold]: [boolean, boolean] = await serials.verifySerial(batchId, serial, req.proof);
      onTrace({ call: "serials.verifySerial(batchId, serial, proof)", value: `(${valid}, ${sold})`, tone: !valid ? "bad" : sold ? "warn" : "good" });
      if (!valid) {
        out.serialCheck = { state: "invalid" };
        return out;
      }
      let soldBy: string | undefined;
      let soldOn: string | undefined;
      if (sold) {
        const logs = await serials.queryFilter(serials.filters.SerialSold(batchId, serialLeaf(batchId, serial)));
        const log = logs.at(-1);
        if (log && "args" in log) {
          const pharmacy = String(log.args[2]);
          soldBy = organizations.find((o) => o.address.toLowerCase() === pharmacy.toLowerCase())?.name ?? shortHex(pharmacy);
          const block = await log.getBlock();
          soldOn = formatDate(block.timestamp);
        }
      }
      out.serialCheck = { state: "valid", sold, soldBy, soldOn };
      return out;
    },
  };
}
