import { getAddress } from "ethers";
import { computeBatchId, formatDate, serialLeaf, shortHex } from "./batch";
import type { BatchInfo, BatchStatus, Organization, TraceLine, VerifyOutcome, VerifyRequest, VerifySource } from "./types";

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
];
const org = (name: string) => ORGS.find((o) => o.name === name)!;

const day = 86_400;
const now = Math.floor(Date.now() / 1000);

interface DemoBatch {
  info: BatchInfo;
  status: Exclude<BatchStatus, "NOT_FOUND" | "EXPIRED">;
  serials: Record<string, { soldBy?: string; soldOn?: string }>;
  custody: string[];
}

function batch(
  manufacturer: string,
  batchNumber: string,
  drugName: string,
  mfgOffsetDays: number,
  expOffsetDays: number,
  extra: Partial<DemoBatch>,
): [string, DemoBatch] {
  const m = org(manufacturer).address;
  const info: BatchInfo = {
    batchNumber,
    drugName,
    manufactureDate: now + mfgOffsetDays * day,
    expiryDate: now + expOffsetDays * day,
    manufacturer: m,
    currentOwner: extra.custody?.at(-1) ?? m,
  };
  return [computeBatchId(m, batchNumber), { info, status: "GENUINE", serials: {}, custody: [m], ...extra }];
}

const BATCHES = new Map<string, DemoBatch>([
  batch("Helix Pharma", "AMX-2611-04", "Amoxicillin 500 mg", -40, 690, {
    serials: {
      "B-001-000118": {},
      "B-001-000412": { soldBy: "Pharmacie Centrale", soldOn: formatDate(now - 3 * day) },
    },
    custody: [org("Helix Pharma").address, org("Atlas Distribution").address, org("Pharmacie Centrale").address],
  }),
  batch("Nordvale Laboratories", "PCM-2604-17", "Paracetamol 1 g", -120, 400, {
    status: "RECALLED",
    custody: [org("Nordvale Laboratories").address, org("Atlas Distribution").address],
  }),
  batch("Aurea Biologics", "IBU-2310-02", "Ibuprofen 400 mg", -800, -12, {
    serials: { "C-210-000007": {} },
    custody: [org("Aurea Biologics").address, org("Pharmacie Centrale").address],
  }),
]);

export const SAMPLES: { label: string; tone: "good" | "warn" | "bad"; req: Required<Pick<VerifyRequest, "manufacturer" | "batchNumber">> & { serial: string } }[] = [
  { label: "Genuine box", tone: "good", req: { manufacturer: org("Helix Pharma").address, batchNumber: "AMX-2611-04", serial: "B-001-000118" } },
  { label: "Already sold", tone: "warn", req: { manufacturer: org("Helix Pharma").address, batchNumber: "AMX-2611-04", serial: "B-001-000412" } },
  { label: "Recalled batch", tone: "bad", req: { manufacturer: org("Nordvale Laboratories").address, batchNumber: "PCM-2604-17", serial: "" } },
  { label: "Expired batch", tone: "warn", req: { manufacturer: org("Aurea Biologics").address, batchNumber: "IBU-2310-02", serial: "" } },
  { label: "Unknown serial", tone: "bad", req: { manufacturer: org("Helix Pharma").address, batchNumber: "AMX-2611-04", serial: "B-999-000001" } },
  { label: "Unknown batch", tone: "bad", req: { manufacturer: org("Helix Pharma").address, batchNumber: "AMX-0000-00", serial: "" } },
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ENUM_LABEL: Record<BatchStatus, string> = { NOT_FOUND: "0 NotFound", GENUINE: "1 Genuine", RECALLED: "2 Recalled", EXPIRED: "3 Expired" };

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
    const status: BatchStatus = !b ? "NOT_FOUND" : b.status === "RECALLED" ? "RECALLED" : b.info.expiryDate < now ? "EXPIRED" : "GENUINE";
    onTrace({ call: "registry.verifyBatch(batchId)", value: ENUM_LABEL[status], tone: status === "GENUINE" ? "good" : status === "EXPIRED" ? "warn" : "bad" });
    if (!b) return { batchId, status };
    await wait(260);

    onTrace({ call: "registry.getBatch(batchId)", value: `"${b.info.drugName}" · exp ${formatDate(b.info.expiryDate)}`, tone: "neutral" });
    await wait(220);
    onTrace({ call: "custody.getCustodyHistory(batchId)", value: `${b.custody.length} holder${b.custody.length > 1 ? "s" : ""}`, tone: "neutral" });

    const out: VerifyOutcome = { batchId, status, batch: b.info, custody: b.custody };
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
};
