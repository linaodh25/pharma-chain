import { Contract, EventLog, id, JsonRpcProvider, type InterfaceAbi, type Log } from "ethers";
import { computeBatchId, formatDate, serialLeaf, shortHex } from "./batch";
import { mergeDirectory } from "./directory";
import type { ActivityEvent, BatchDetails, BatchStatus, Organization, RoleHolder, RoleLabel, TraceLine, VerifyOutcome, VerifyRequest, VerifySource } from "./types";
import { VERIFY_RESULT } from "./types";
import { findProof } from "./serialStore";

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
  /** Block of the deployment: event queries start here (public RPCs limit block ranges). */
  deployBlock?: number;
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
  // cacheTimeout -1: never serve a cached "latest" block. After a transaction the pages re-read the chain
  // immediately; with ethers' default 250 ms cache they could still show the state from before it.
  const provider = new JsonRpcProvider(import.meta.env.VITE_RPC_URL || defaultRpc(cfg.chainId), cfg.chainId, { cacheTimeout: -1, staticNetwork: true });
  const registry = new Contract(cfg.BatchRegistry.address, cfg.BatchRegistry.abi, provider);
  const custody = new Contract(cfg.Custody.address, cfg.Custody.abi, provider);
  const serials = new Contract(cfg.SerialsAndRecall.address, cfg.SerialsAndRecall.abi, provider);

  const fromBlock = cfg.deployBlock ?? 0;
  const blockTimes = new Map<number, number>();
  const timeOf = async (log: Log) => {
    if (!blockTimes.has(log.blockNumber)) blockTimes.set(log.blockNumber, (await provider.getBlock(log.blockNumber))?.timestamp ?? 0);
    return blockTimes.get(log.blockNumber)!;
  };
  const args = (log: Log) => (log as EventLog).args;
  const order = (a: Log, b: Log) => a.blockNumber - b.blockNumber || a.index - b.index;

  const roleCache = new Map<string, RoleLabel | undefined>();
  async function roleOf(address: string): Promise<RoleLabel | undefined> {
    const key = address.toLowerCase();
    if (!roleCache.has(key)) {
      const known = organizations.find((o) => o.address.toLowerCase() === key)?.role;
      let role = known;
      if (!role) {
        for (const r of ["PHARMACY", "DISTRIBUTOR", "MANUFACTURER", "REGULATOR"] as const) {
          if (await registry.hasRole(id(r), address)) {
            role = (r[0] + r.slice(1).toLowerCase()) as RoleLabel;
            break;
          }
        }
      }
      roleCache.set(key, role);
    }
    return roleCache.get(key);
  }

  async function details(batchId: string): Promise<BatchDetails> {
    const status: BatchStatus = VERIFY_RESULT[Number(await registry.verifyBatch(batchId))];
    const explorerTx = cfg.chainId === SEPOLIA_CHAIN_ID ? "https://sepolia.etherscan.io/tx/" : undefined;
    const empty: BatchDetails = { batchId, status, custody: [], recalls: [], serialsSet: false, soldCount: 0, explorerTx };
    if (status === "NOT_FOUND") return empty;

    const b = await registry.getBatch(batchId);
    const batch = {
      batchNumber: b.batchNumber as string,
      drugName: b.drugName as string,
      manufactureDate: Number(b.manufactureDate),
      expiryDate: Number(b.expiryDate),
      manufacturer: b.manufacturer as string,
      currentOwner: b.currentOwner as string,
    };

    const [registered, initiated, accepted, cancelled, recallLogs, soldLogs, root] = await Promise.all([
      registry.queryFilter(registry.filters.BatchRegistered(batchId), fromBlock),
      custody.queryFilter(custody.filters.TransferInitiated(batchId), fromBlock),
      custody.queryFilter(custody.filters.TransferAccepted(batchId), fromBlock),
      custody.queryFilter(custody.filters.TransferCancelled(batchId), fromBlock),
      serials.queryFilter(serials.filters.BatchRecallStatusChanged(batchId), fromBlock),
      serials.queryFilter(serials.filters.SerialSold(batchId), fromBlock),
      serials.serialsRoot(batchId) as Promise<string>,
    ]);

    const reg = registered[0];
    const steps = [
      { holder: batch.manufacturer, role: "Manufacturer" as RoleLabel, kind: "registered" as const, at: reg ? await timeOf(reg) : undefined, tx: reg?.transactionHash },
      ...(await Promise.all(
        accepted.sort(order).map(async (log) => ({
          holder: String(args(log)[2]),
          role: await roleOf(String(args(log)[2])),
          kind: "received" as const,
          at: await timeOf(log),
          tx: log.transactionHash,
        })),
      )),
    ];

    // Pending = the latest initiation with no acceptance or cancellation after it.
    const lastInit = initiated.sort(order).at(-1);
    const closed = lastInit && [...accepted, ...cancelled].some((l) => order(l, lastInit) > 0);
    const pending = lastInit && !closed ? { from: String(args(lastInit)[1]), to: String(args(lastInit)[2]), at: await timeOf(lastInit) } : undefined;

    const recalls = await Promise.all(
      recallLogs.sort(order).map(async (log) => ({ recalled: Boolean(args(log)[1]), by: String(args(log)[2]), at: await timeOf(log), tx: log.transactionHash })),
    );

    return { ...empty, batch, custody: steps, pending, recalls, serialsSet: !/^0x0+$/.test(root), soldCount: soldLogs.length };
  }

  const ROLE_BY_HASH = new Map<string, RoleLabel>(
    (["Regulator", "Manufacturer", "Distributor", "Pharmacy"] as const).map((r) => [id(r.toUpperCase()).toLowerCase(), r]),
  );
  const directory = () => mergeDirectory(organizations);
  const nameOf = (a: string) => directory().find((o) => o.address.toLowerCase() === a.toLowerCase())?.name;

  /** Every event of the three contracts, oldest first (the event indexer of section 6, done in the browser). */
  async function activity(): Promise<ActivityEvent[]> {
    const [regLogs, custodyLogs, serialLogs] = await Promise.all([
      registry.queryFilter("*", fromBlock),
      custody.queryFilter("*", fromBlock),
      serials.queryFilter("*", fromBlock),
    ]);
    const all = [...regLogs, ...custodyLogs, ...serialLogs].filter((l): l is EventLog => "eventName" in l).sort(order);
    const out: ActivityEvent[] = [];
    for (const log of all) {
      const a = log.args;
      const base = { at: await timeOf(log), tx: log.transactionHash };
      switch (log.eventName) {
        case "BatchRegistered":
          out.push({ ...base, type: "registered", batchId: a[0], actors: [a[1]], detail: `${a[3]} · ${a[2]}` });
          break;
        case "SerialsRootSet":
          out.push({ ...base, type: "serials", batchId: a[0], actors: [(await log.getTransaction()).from] });
          break;
        case "TransferInitiated":
          out.push({ ...base, type: "transfer-started", batchId: a[0], actors: [a[1], a[2]] });
          break;
        case "TransferAccepted":
          out.push({ ...base, type: "transfer-accepted", batchId: a[0], actors: [a[2], a[1]] });
          break;
        case "TransferCancelled":
          out.push({ ...base, type: "transfer-cancelled", batchId: a[0], actors: [a[1]] });
          break;
        case "SerialSold":
          out.push({ ...base, type: "sold", batchId: a[0], actors: [a[2]] });
          break;
        case "BatchRecallStatusChanged":
          out.push({ ...base, type: a[1] ? "recalled" : "unrecalled", batchId: a[0], actors: [a[2]] });
          break;
        case "RoleGranted":
        case "RoleRevoked": {
          const role = ROLE_BY_HASH.get(String(a[0]).toLowerCase());
          if (role) out.push({ ...base, type: log.eventName === "RoleGranted" ? "role-granted" : "role-revoked", actors: [a[2], a[1]], detail: role });
          break;
        }
        case "ModuleSet": {
          const which = String(a[0]).toLowerCase() === cfg.Custody.address.toLowerCase() ? "Custody" : String(a[0]).toLowerCase() === cfg.SerialsAndRecall.address.toLowerCase() ? "SerialsAndRecall" : shortHex(a[0]);
          out.push({ ...base, type: "module", actors: [(await log.getTransaction()).from, a[0]], detail: `${which} ${a[1] ? "allowed" : "disabled"}` });
          break;
        }
      }
    }
    return out.reverse();
  }

  /** AccessControl cannot list role holders: replay RoleGranted / RoleRevoked in order. */
  async function roleHolders(): Promise<RoleHolder[]> {
    const [granted, revoked] = await Promise.all([
      registry.queryFilter(registry.filters.RoleGranted(), fromBlock),
      registry.queryFilter(registry.filters.RoleRevoked(), fromBlock),
    ]);
    const current = new Map<string, RoleHolder>();
    for (const log of [...granted, ...revoked].sort(order)) {
      const a = args(log);
      const role = ROLE_BY_HASH.get(String(a[0]).toLowerCase());
      if (!role) continue;
      const key = `${role}:${String(a[1]).toLowerCase()}`;
      if ((log as EventLog).eventName === "RoleGranted") current.set(key, { address: String(a[1]), role, at: await timeOf(log) });
      else current.delete(key);
    }
    return [...current.values()];
  }

  async function system() {
    const [c, s] = await Promise.all([registry.isModule(cfg.Custody.address) as Promise<boolean>, registry.isModule(cfg.SerialsAndRecall.address) as Promise<boolean>]);
    return {
      registry: cfg.BatchRegistry.address,
      modules: [
        { name: "Custody" as const, address: cfg.Custody.address, allowed: c },
        { name: "SerialsAndRecall" as const, address: cfg.SerialsAndRecall.address, allowed: s },
      ],
    };
  }

  async function listBatches(): Promise<BatchDetails[]> {
    const logs = await registry.queryFilter(registry.filters.BatchRegistered(), fromBlock);
    return Promise.all(logs.sort(order).map((log) => details(String(args(log)[0]))));
  }

  return {
    details,
    listBatches,
    activity,
    roleHolders,
    system,
    directory,
    batchExists: (batchId: string) => registry.batchExists(batchId) as Promise<boolean>,
    async serialsRoot(batchId: string) {
      const root: string = await serials.serialsRoot(batchId);
      return /^0x0+$/.test(root) ? undefined : root;
    },
    mode: "chain",
    networkLabel: `${networkName(cfg.chainId)} · read-only`,
    get manufacturers() {
      return directory().filter((o) => o.role === "Manufacturer");
    },
    nameOf,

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
      let proof = req.proof;
      if (!proof) {
        const found = await findProof(batchId, serial, root);
        if (found === null) {
          out.serialCheck = { state: "invalid" };
          onTrace({ call: "serial store: proof(batchId, serial)", value: "not in this batch's list", tone: "bad" });
          return out;
        }
        if (!found) {
          out.serialCheck = { state: "no-proof" };
          onTrace({ call: "serials.verifySerial(…)", value: "needs the proof from the box QR", tone: "warn" });
          return out;
        }
        proof = found;
        onTrace({ call: "serial store: proof(batchId, serial)", value: `${proof.length} hashes`, tone: "neutral" });
      }

      const [valid, sold]: [boolean, boolean] = await serials.verifySerial(batchId, serial, proof);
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
          soldBy = nameOf(pharmacy) ?? shortHex(pharmacy);
          const block = await log.getBlock();
          soldOn = formatDate(block.timestamp);
        }
      }
      out.serialCheck = { state: "valid", sold, soldBy, soldOn };
      return out;
    },
  };
}
