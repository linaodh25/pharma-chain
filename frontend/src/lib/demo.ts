import { getAddress } from "ethers";
import { computeBatchId, formatDate, serialLeaf, shortHex } from "./batch";
import { buildSerialsTree } from "./merkle";
import type {
  BatchDetails,
  BatchInfo,
  BatchStatus,
  Organization,
  RegisterInput,
  TraceLine,
  VerifyOutcome,
  VerifyRequest,
  VerifySource,
} from "./types";

/**
 * Sample data used until contracts.json is delivered by the blockchain team.
 * Every organisation and address here is fictional.
 */
const addr = (hex: string) => getAddress(hex.toLowerCase());

const ORGS: Organization[] = [
  { name: "Helix Pharma", address: addr("0x7a3f1c9e5b2d4a6f8e0c1b3d5f7a9c2e4b6d8f01"), role: "Manufacturer", city: "Algiers" },
  { name: "Nordvale Laboratories", address: addr("0x2b8e4d6f0a1c3e5b7d9f1a3c5e7b9d0f2a4c6e81"), role: "Manufacturer", city: "Oran" },
  { name: "Aurea Biologics", address: addr("0x9c1e3a5b7d9f0b2d4f6a8c0e1b3d5f7a9c2e4b61"), role: "Manufacturer", city: "Constantine" },
  { name: "Atlas Distribution", address: addr("0x4d6f8a0c2e4b6d8f1a3c5e7b9d0f2a4c6e8b1d31"), role: "Distributor", city: "Blida" },
  { name: "Pharmacie Centrale", address: addr("0x6e8b0d2f4a6c8e1b3d5f7a9c2e4b6d8f0a1c3e51"), role: "Pharmacy", city: "Algiers" },
  { name: "Pharmacie du Port", address: addr("0x8f0a2c4e6b8d0f1a3c5e7b9d2f4a6c8e0b1d3f71"), role: "Pharmacy", city: "Annaba" },
  { name: "National Regulator (demo)", address: addr("0x1c3e5a7b9d0f2a4c6e8b1d3f5a7c9e0b2d4f6a91"), role: "Regulator" },
];
const org = (name: string) => ORGS.find((o) => o.name === name)!;

const DAY = 86_400;
const now = Math.floor(Date.now() / 1000);
const ago = (days: number) => now - days * DAY;

interface DemoBatch {
  info: BatchInfo;
  status: Exclude<BatchStatus, "NOT_FOUND" | "EXPIRED">;
  serials: Record<string, { soldBy?: string; soldOn?: string }>;
  custody: { name: string; daysAgo: number }[]; // first entry = manufacturer registering it
  recalls: { recalled: boolean; by: string; daysAgo: number }[];
  pending?: { from: string; to: string; daysAgo: number };
}

function batch(
  manufacturer: string,
  batchNumber: string,
  drugName: string,
  expiresInDays: number,
  rest: Omit<DemoBatch, "info" | "status"> & { status?: DemoBatch["status"] },
): [string, DemoBatch] {
  const m = org(manufacturer).address;
  const info: BatchInfo = {
    batchNumber,
    drugName,
    manufactureDate: ago(rest.custody[0].daysAgo + 2),
    expiryDate: now + expiresInDays * DAY,
    manufacturer: m,
    currentOwner: org(rest.custody.at(-1)!.name).address,
  };
  return [computeBatchId(m, batchNumber), { status: "GENUINE", ...rest, info }];
}

const BATCHES = new Map<string, DemoBatch>([
  batch("Helix Pharma", "AMX-2611-04", "Amoxicillin 500 mg", 690, {
    serials: {
      "B-001-000118": {},
      "B-001-000412": { soldBy: "Pharmacie Centrale", soldOn: formatDate(ago(3)) },
      "B-001-000519": { soldBy: "Pharmacie Centrale", soldOn: formatDate(ago(2)) },
    },
    custody: [
      { name: "Helix Pharma", daysAgo: 40 },
      { name: "Atlas Distribution", daysAgo: 33 },
      { name: "Pharmacie Centrale", daysAgo: 20 },
    ],
    recalls: [],
  }),
  batch("Helix Pharma", "AMX-2611-05", "Amoxicillin 500 mg", 700, {
    serials: { "B-002-000001": {} },
    custody: [
      { name: "Helix Pharma", daysAgo: 9 },
      { name: "Atlas Distribution", daysAgo: 4 },
    ],
    pending: { from: "Atlas Distribution", to: "Pharmacie du Port", daysAgo: 1 },
    recalls: [],
  }),
  batch("Nordvale Laboratories", "PCM-2604-17", "Paracetamol 1 g", 400, {
    status: "RECALLED",
    serials: {},
    custody: [
      { name: "Nordvale Laboratories", daysAgo: 118 },
      { name: "Atlas Distribution", daysAgo: 101 },
    ],
    recalls: [
      { recalled: true, by: "National Regulator (demo)", daysAgo: 64 },
      { recalled: false, by: "National Regulator (demo)", daysAgo: 58 },
      { recalled: true, by: "Nordvale Laboratories", daysAgo: 5 },
    ],
  }),
  batch("Aurea Biologics", "IBU-2310-02", "Ibuprofen 400 mg", -12, {
    serials: { "C-210-000007": {} },
    custody: [
      { name: "Aurea Biologics", daysAgo: 790 },
      { name: "Pharmacie Centrale", daysAgo: 760 },
    ],
    recalls: [],
  }),
]);

/** In demo mode the workspace acts as this manufacturer (no real wallet needed). */
export const DEMO_MANUFACTURER = org("Helix Pharma");

/** Batches registered from the demo workspace survive a page reload in this tab. */
const STORE_KEY = "pc-demo-batches";
try {
  const saved = JSON.parse(sessionStorage.getItem(STORE_KEY) ?? "[]") as [string, DemoBatch][];
  saved.forEach(([id, b]) => BATCHES.set(id, b));
} catch {
  /* storage unavailable: demo batches only live until reload */
}

/** Simulates registerBatch: same checks as the contract, then a fake confirmation delay. */
export async function demoRegisterBatch(input: RegisterInput, onSent: (txHash?: string) => void) {
  await wait(900); // "confirm in wallet"
  if (input.expiryDate <= input.manufactureDate) throw { revert: { name: "InvalidDates" } };
  const batchId = computeBatchId(DEMO_MANUFACTURER.address, input.batchNumber);
  if (BATCHES.has(batchId)) throw { revert: { name: "BatchAlreadyExists" } };
  onSent();
  await wait(1400); // "mined"
  const b: DemoBatch = {
    info: { ...input, manufacturer: DEMO_MANUFACTURER.address, currentOwner: DEMO_MANUFACTURER.address },
    status: "GENUINE",
    serials: {},
    custody: [{ name: DEMO_MANUFACTURER.name, daysAgo: 0 }],
    recalls: [],
  };
  BATCHES.set(batchId, b);
  persist();
  return { batchId };
}

function persist() {
  try {
    const mine = [...BATCHES.entries()].filter(([, x]) => x.custody[0].daysAgo === 0);
    sessionStorage.setItem(STORE_KEY, JSON.stringify(mine));
  } catch {
    /* ignore */
  }
}

const findBatch = (batchId: string) => BATCHES.get(batchId.toLowerCase()) ?? BATCHES.get(batchId);

/** Serial list of a demo batch (the demo keeps the plain list instead of only the root). */
export function demoSerialList(batchId: string): string[] | undefined {
  const keys = Object.keys(findBatch(batchId)?.serials ?? {});
  return keys.length ? keys : undefined;
}

/** Simulates setSerialsRoot with the same checks as the contract. */
export async function demoSetSerials(batchId: string, serials: string[], onSent: (txHash?: string) => void) {
  await wait(900);
  const b = findBatch(batchId);
  if (!b) throw { revert: { name: "BatchNotFound" } };
  if (b.info.manufacturer !== DEMO_MANUFACTURER.address) throw { revert: { name: "NotAuthorized" } };
  if (Object.keys(b.serials).length) throw { revert: { name: "RootAlreadySet" } };
  onSent();
  await wait(1400);
  b.serials = Object.fromEntries(serials.map((s) => [s, {}]));
  persist();
}

export const SAMPLES: { label: string; tone: "good" | "warn" | "bad"; req: Required<Pick<VerifyRequest, "manufacturer" | "batchNumber">> & { serial: string } }[] = [
  { label: "Genuine box", tone: "good", req: { manufacturer: org("Helix Pharma").address, batchNumber: "AMX-2611-04", serial: "B-001-000118" } },
  { label: "Already sold", tone: "warn", req: { manufacturer: org("Helix Pharma").address, batchNumber: "AMX-2611-04", serial: "B-001-000412" } },
  { label: "Recalled batch", tone: "bad", req: { manufacturer: org("Nordvale Laboratories").address, batchNumber: "PCM-2604-17", serial: "" } },
  { label: "Expired batch", tone: "warn", req: { manufacturer: org("Aurea Biologics").address, batchNumber: "IBU-2310-02", serial: "" } },
  { label: "Unknown serial", tone: "bad", req: { manufacturer: org("Helix Pharma").address, batchNumber: "AMX-2611-04", serial: "B-999-000001" } },
  { label: "Unknown batch", tone: "bad", req: { manufacturer: org("Helix Pharma").address, batchNumber: "AMX-0000-00", serial: "" } },
];

/** Demo batch ids, handy for links (e.g. the "in transit" batch). */
export const DEMO_BATCH_IDS = [...BATCHES.keys()];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ENUM_LABEL: Record<BatchStatus, string> = { NOT_FOUND: "0 NotFound", GENUINE: "1 Genuine", RECALLED: "2 Recalled", EXPIRED: "3 Expired" };
const statusOf = (b?: DemoBatch): BatchStatus => (!b ? "NOT_FOUND" : b.status === "RECALLED" ? "RECALLED" : b.info.expiryDate < now ? "EXPIRED" : "GENUINE");

export const demoSource: VerifySource = {
  mode: "demo",
  networkLabel: "Demo data",
  manufacturers: ORGS.filter((o) => o.role === "Manufacturer"),
  nameOf: (a) => ORGS.find((o) => o.address.toLowerCase() === a.toLowerCase())?.name,

  async verify(req: VerifyRequest, onTrace: (l: TraceLine) => void): Promise<VerifyOutcome> {
    const batchId = req.batchId ?? computeBatchId(req.manufacturer!, req.batchNumber!.trim());
    onTrace({ call: req.batchId ? "batchId (from QR)" : "batchId = keccak256(abi.encode(manufacturer, batchNumber))", value: shortHex(batchId, 10, 6), tone: "neutral" });
    await wait(320);

    const b = BATCHES.get(batchId);
    const status = statusOf(b);
    onTrace({ call: "registry.verifyBatch(batchId)", value: ENUM_LABEL[status], tone: status === "GENUINE" ? "good" : status === "EXPIRED" ? "warn" : "bad" });
    if (!b) return { batchId, status };
    await wait(260);

    onTrace({ call: "registry.getBatch(batchId)", value: `"${b.info.drugName}" · exp ${formatDate(b.info.expiryDate)}`, tone: "neutral" });
    await wait(220);
    const custody = b.custody.map((c) => org(c.name).address);
    onTrace({ call: "custody.getCustodyHistory(batchId)", value: `${custody.length} holder${custody.length > 1 ? "s" : ""}`, tone: "neutral" });

    const out: VerifyOutcome = { batchId, status, batch: b.info, custody };
    const serial = req.serial?.trim();
    if (!serial) return out;

    await wait(300);
    out.serial = serial;
    if (!Object.keys(b.serials).length) {
      out.serialCheck = { state: "no-root" };
      onTrace({ call: "serials.serialsRoot(batchId)", value: "0x0 (not published)", tone: "warn" });
      return out;
    }
    const s = b.serials[serial];
    out.serialCheck = s ? { state: "valid", sold: !!s.soldBy, soldBy: s.soldBy, soldOn: s.soldOn } : { state: "invalid" };
    onTrace({
      call: "serials.verifySerial(batchId, serial, proof)",
      value: s ? `(true, ${!!s.soldBy})` : "(false, false)",
      tone: !s ? "bad" : s.soldBy ? "warn" : "good",
    });
    if (s?.soldBy) onTrace({ call: "SerialSold(batchId, leaf)", value: shortHex(serialLeaf(batchId, serial), 10, 6), tone: "neutral" });
    return out;
  },

  async batchExists(batchId: string) {
    return !!findBatch(batchId);
  },

  async serialsRoot(batchId: string) {
    const list = demoSerialList(batchId);
    return list ? buildSerialsTree(batchId, list).root : undefined;
  },

  async details(batchId: string): Promise<BatchDetails> {
    await wait(450);
    const b = findBatch(batchId);
    const status = statusOf(b);
    if (!b) return { batchId, status, custody: [], recalls: [], serialsSet: false, soldCount: 0 };
    return {
      batchId,
      status,
      batch: b.info,
      custody: b.custody.map((c, i) => ({
        holder: org(c.name).address,
        role: org(c.name).role,
        kind: i === 0 ? "registered" : "received",
        at: ago(c.daysAgo),
      })),
      pending: b.pending && { from: org(b.pending.from).address, to: org(b.pending.to).address, at: ago(b.pending.daysAgo) },
      recalls: b.recalls.map((r) => ({ recalled: r.recalled, by: org(r.by).address, at: ago(r.daysAgo) })),
      serialsSet: Object.keys(b.serials).length > 0,
      soldCount: Object.values(b.serials).filter((s) => s.soldBy).length,
    };
  },
};
