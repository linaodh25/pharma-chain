import { getAddress } from "ethers";
import { computeBatchId, formatDate, serialLeaf, shortHex } from "./batch";
import { buildSerialsTree } from "./merkle";
import type {
  ActivityEvent,
  BatchDetails,
  BatchInfo,
  BatchStatus,
  Organization,
  RegisterInput,
  RoleHolder,
  RoleLabel,
  TraceLine,
  VerifyOutcome,
  VerifyRequest,
  VerifySource,
} from "./types";

/**
 * Sample data used until contracts.json is delivered by the blockchain team.
 * Every organisation and address here is fictional. The demo can act as any organisation
 * (account menu → "Act as"), and every write action runs the same checks as the contracts.
 */
const addr = (hex: string) => getAddress(hex.toLowerCase());

const SEED_ORGS: Organization[] = [
  { name: "Helix Pharma", address: addr("0x7a3f1c9e5b2d4a6f8e0c1b3d5f7a9c2e4b6d8f01"), role: "Manufacturer", city: "Algiers" },
  { name: "Nordvale Laboratories", address: addr("0x2b8e4d6f0a1c3e5b7d9f1a3c5e7b9d0f2a4c6e81"), role: "Manufacturer", city: "Oran" },
  { name: "Aurea Biologics", address: addr("0x9c1e3a5b7d9f0b2d4f6a8c0e1b3d5f7a9c2e4b61"), role: "Manufacturer", city: "Constantine" },
  { name: "Atlas Distribution", address: addr("0x4d6f8a0c2e4b6d8f1a3c5e7b9d0f2a4c6e8b1d31"), role: "Distributor", city: "Blida" },
  { name: "Pharmacie Centrale", address: addr("0x6e8b0d2f4a6c8e1b3d5f7a9c2e4b6d8f0a1c3e51"), role: "Pharmacy", city: "Algiers" },
  { name: "Pharmacie du Port", address: addr("0x8f0a2c4e6b8d0f1a3c5e7b9d2f4a6c8e0b1d3f71"), role: "Pharmacy", city: "Annaba" },
  { name: "National Regulator (demo)", address: addr("0x1c3e5a7b9d0f2a4c6e8b1d3f5a7c9e0b2d4f6a91"), role: "Regulator", city: "Algiers" },
];
const seed = (name: string) => SEED_ORGS.find((o) => o.name === name)!.address;

/** Fictional contract addresses shown on the System page in demo mode. */
const DEMO_CONTRACTS = {
  registry: addr("0x5fbdb2315678afecb367f032d93f642f64180aa3"),
  custody: addr("0xe7f1725e7734ce288f8367e1bb143e90bb3f0512"),
  serials: addr("0x9fe46736679d2d9a65f0992f2272de9f3c7fa6e0"),
};

const DAY = 86_400;
const nowS = () => Math.floor(Date.now() / 1000);
const ago = (days: number) => nowS() - days * DAY;

interface DemoBatch {
  info: BatchInfo;
  recalled: boolean;
  serials: Record<string, { soldBy?: string; soldAt?: number }>;
  serialsAt?: number;
  custody: { holder: string; at: number }[]; // first entry = manufacturer registering it
  recalls: { recalled: boolean; by: string; at: number }[];
  pending?: { from: string; to: string; at: number };
}

interface DemoState {
  batches: [string, DemoBatch][];
  orgs: Organization[];
  holders: RoleHolder[];
  modules: { custody: boolean; serials: boolean };
  /** Events that cannot be rebuilt from the batch data: initiations, cancellations, roles, modules. */
  log: ActivityEvent[];
}

function seedState(): DemoState {
  const batches: [string, DemoBatch][] = [];
  const log: ActivityEvent[] = [];
  function batch(
    manufacturer: string,
    batchNumber: string,
    drugName: string,
    expiresInDays: number,
    holders: [string, number][], // [org name, days ago]
    extra: { serials?: Record<string, number | null>; recalls?: [boolean, string, number][]; pending?: [string, string, number] } = {},
  ) {
    const m = seed(manufacturer);
    const custody = holders.map(([n, d]) => ({ holder: seed(n), at: ago(d) }));
    const owner = custody.at(-1)!.holder;
    const recalls = (extra.recalls ?? []).map(([recalled, by, d]) => ({ recalled, by: seed(by), at: ago(d) }));
    const serials = Object.fromEntries(
      Object.entries(extra.serials ?? {}).map(([s, soldDaysAgo]) => [s, soldDaysAgo === null ? {} : { soldBy: owner, soldAt: ago(soldDaysAgo) }]),
    );
    const b: DemoBatch = {
      info: { batchNumber, drugName, manufactureDate: ago(holders[0][1] + 2), expiryDate: nowS() + expiresInDays * DAY, manufacturer: m, currentOwner: owner },
      recalled: recalls.at(-1)?.recalled ?? false,
      serials,
      serialsAt: extra.serials ? ago(holders[0][1]) + 3600 : undefined,
      custody,
      recalls,
    };
    const id = computeBatchId(m, batchNumber);
    // Every accepted handover was initiated first.
    custody.slice(1).forEach((c, i) => log.push({ type: "transfer-started", batchId: id, actors: [custody[i].holder, c.holder], at: c.at - DAY }));
    if (extra.pending) {
      const [from, to, d] = extra.pending;
      b.pending = { from: seed(from), to: seed(to), at: ago(d) };
      log.push({ type: "transfer-started", batchId: id, actors: [seed(from), seed(to)], at: ago(d) });
    }
    batches.push([id, b]);
  }

  batch("Helix Pharma", "AMX-2611-04", "Amoxicillin 500 mg", 690, [["Helix Pharma", 40], ["Atlas Distribution", 33], ["Pharmacie Centrale", 20]], {
    serials: { "B-001-000118": null, "B-001-000412": 3, "B-001-000519": 2, "B-001-000733": null, "B-001-000804": null },
  });
  batch("Helix Pharma", "AMX-2611-05", "Amoxicillin 500 mg", 700, [["Helix Pharma", 9], ["Atlas Distribution", 4]], {
    serials: { "B-002-000001": null, "B-002-000002": null },
    pending: ["Atlas Distribution", "Pharmacie du Port", 1],
  });
  batch("Helix Pharma", "CIP-2611-09", "Ciprofloxacin 500 mg", 540, [["Helix Pharma", 6]], {
    serials: { "C-009-000001": null, "C-009-000002": null, "C-009-000003": null },
  });
  batch("Nordvale Laboratories", "PCM-2604-17", "Paracetamol 1 g", 400, [["Nordvale Laboratories", 118], ["Atlas Distribution", 101]], {
    recalls: [
      [true, "National Regulator (demo)", 64],
      [false, "National Regulator (demo)", 58],
      [true, "Nordvale Laboratories", 5],
    ],
  });
  batch("Nordvale Laboratories", "MET-2609-11", "Metformin 850 mg", 75, [["Nordvale Laboratories", 30], ["Atlas Distribution", 21]], {
    serials: { "M-011-000001": null, "M-011-000002": null, "M-011-000003": null },
    pending: ["Atlas Distribution", "Pharmacie Centrale", 2],
  });
  batch("Aurea Biologics", "ATV-2610-03", "Atorvastatin 20 mg", 420, [["Aurea Biologics", 25], ["Atlas Distribution", 12]]);
  batch("Aurea Biologics", "IBU-2310-02", "Ibuprofen 400 mg", -12, [["Aurea Biologics", 790], ["Pharmacie Centrale", 760]], {
    serials: { "C-210-000007": null },
  });

  const regulator = seed("National Regulator (demo)");
  const holders: RoleHolder[] = SEED_ORGS.map((o, i) => ({ address: o.address, role: o.role, at: ago(210 - i) }));
  holders.forEach((h) => log.push({ type: "role-granted", actors: [regulator, h.address], detail: h.role, at: h.at }));
  log.push({ type: "module", actors: [regulator, DEMO_CONTRACTS.custody], detail: "Custody allowed", at: ago(211) });
  log.push({ type: "module", actors: [regulator, DEMO_CONTRACTS.serials], detail: "SerialsAndRecall allowed", at: ago(211) });
  return { batches, orgs: SEED_ORGS.map((o) => ({ ...o })), holders, modules: { custody: true, serials: true }, log };
}

/** The demo state lives in this browser tab (sessionStorage) so actions survive a reload. */
const STATE_KEY = "pc-demo-state-v2";
const ACTOR_KEY = "pc-demo-actor";

function loadState(): DemoState {
  try {
    const raw = sessionStorage.getItem(STATE_KEY);
    if (raw) return JSON.parse(raw) as DemoState;
  } catch {
    /* storage unavailable or old format */
  }
  return seedState();
}

const state = loadState();
const BATCHES = new Map<string, DemoBatch>(state.batches);

function persist() {
  try {
    state.batches = [...BATCHES.entries()];
    sessionStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {
    /* ignore: the demo then only lives until reload */
  }
}

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const orgByAddress = (a: string) => state.orgs.find((o) => same(o.address, a));
const hasRole = (a: string, role: RoleLabel) => state.holders.some((h) => h.role === role && same(h.address, a));
const rolesOf = (a: string) => state.holders.filter((h) => same(h.address, a)).map((h) => h.role);

/** The organisation the demo acts as (default: the manufacturer Helix Pharma). */
function loadActor(): Organization {
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem(ACTOR_KEY);
  } catch {
    /* ignore */
  }
  return (saved && orgByAddress(saved)) || orgByAddress(seed("Helix Pharma"))!;
}
export const DEMO_ACTOR: Organization = loadActor();
export const demoActorRoles = (): RoleLabel[] => rolesOf(DEMO_ACTOR.address);

/** Organisations the demo can act as: every address that holds at least one role. */
export function demoActors(): (Organization & { roles: RoleLabel[] })[] {
  return state.orgs.map((o) => ({ ...o, roles: rolesOf(o.address) })).filter((o) => o.roles.length);
}

export function setDemoActor(address: string) {
  try {
    sessionStorage.setItem(ACTOR_KEY, address);
  } catch {
    /* ignore */
  }
  window.location.reload();
}

export function resetDemo() {
  try {
    sessionStorage.removeItem(STATE_KEY);
    sessionStorage.removeItem(ACTOR_KEY);
    sessionStorage.removeItem("pc-demo-batches"); // older format
  } catch {
    /* ignore */
  }
  window.location.reload();
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const revert = (name: string) => ({ revert: { name } });
/** "Confirm in wallet" delay, then the checks (like a reverted estimateGas), then "mined". */
async function simulate(checks: () => void, onSent: (txHash?: string) => void, apply: () => void) {
  await wait(700);
  checks();
  onSent();
  await wait(1100);
  apply();
  persist();
  window.dispatchEvent(new Event("pc:data-changed"));
}

const me = () => DEMO_ACTOR.address;
const findEntry = (batchId: string) => [...BATCHES.entries()].find(([k]) => same(k, batchId));
const findBatch = (batchId: string) => findEntry(batchId)?.[1];
function mustFind(batchId: string) {
  const b = findBatch(batchId);
  if (!b) throw revert("BatchNotFound");
  return b;
}
function requireActive(b: DemoBatch) {
  if (b.recalled) throw revert("BatchRecalled");
  if (nowS() > b.info.expiryDate) throw revert("BatchExpired");
}
/** Custody._isTransferAllowed: manufacturer → distributor or pharmacy, distributor → pharmacy. */
function transferAllowed(from: string, to: string) {
  if (hasRole(from, "Manufacturer")) return hasRole(to, "Distributor") || hasRole(to, "Pharmacy");
  if (hasRole(from, "Distributor")) return hasRole(to, "Pharmacy");
  return false;
}

/** Simulates registerBatch: same checks as the contract, then a fake confirmation delay. */
export async function demoRegisterBatch(input: RegisterInput, onSent: (txHash?: string) => void) {
  const batchId = computeBatchId(me(), input.batchNumber);
  await simulate(
    () => {
      if (!hasRole(me(), "Manufacturer")) throw revert("NotAuthorized");
      if (!input.batchNumber.trim() || !input.drugName.trim()) throw revert("EmptyField");
      if (input.expiryDate <= input.manufactureDate || input.manufactureDate > nowS()) throw revert("InvalidDates");
      if (input.expiryDate <= nowS()) throw revert("BatchExpired"); // WHO GDP: no out-of-date stock enters the chain
      if (findBatch(batchId)) throw revert("BatchAlreadyExists");
    },
    onSent,
    () => BATCHES.set(batchId, { info: { ...input, manufacturer: me(), currentOwner: me() }, recalled: false, serials: {}, custody: [{ holder: me(), at: nowS() }], recalls: [] }),
  );
  return { batchId };
}

/** Serial list of a demo batch (the demo keeps the plain list instead of only the root). */
export function demoSerialList(batchId: string): string[] | undefined {
  const keys = Object.keys(findBatch(batchId)?.serials ?? {});
  return keys.length ? keys : undefined;
}

/** Simulates setSerialsRoot with the same checks as the contract. */
export async function demoSetSerials(batchId: string, serials: string[], onSent: (txHash?: string) => void) {
  await simulate(
    () => {
      const b = mustFind(batchId);
      if (!same(b.info.manufacturer, me())) throw revert("NotAuthorized");
      if (Object.keys(b.serials).length) throw revert("RootAlreadySet");
    },
    onSent,
    () => {
      const b = findBatch(batchId)!;
      b.serials = Object.fromEntries(serials.map((s) => [s, {}]));
      b.serialsAt = nowS();
    },
  );
}

/** Simulates recallBatch: batch manufacturer or regulator, same as the contract. */
export async function demoRecall(batchId: string, onSent: (txHash?: string) => void) {
  await simulate(
    () => {
      const b = mustFind(batchId);
      if (!same(b.info.manufacturer, me()) && !hasRole(me(), "Regulator")) throw revert("NotAuthorized");
      if (b.recalled) throw revert("AlreadyRecalled");
      if (!state.modules.serials) throw revert("NotModule"); // registry.setStatus is onlyModule
    },
    onSent,
    () => {
      const b = findBatch(batchId)!;
      b.recalled = true;
      b.recalls.push({ recalled: true, by: me(), at: nowS() });
    },
  );
}

/** Simulates unrecallBatch: regulator only. */
export async function demoUnrecall(batchId: string, onSent: (txHash?: string) => void) {
  await simulate(
    () => {
      if (!hasRole(me(), "Regulator")) throw revert("NotAuthorized");
      const b = mustFind(batchId);
      if (!b.recalled) throw revert("NotRecalled");
      if (!state.modules.serials) throw revert("NotModule");
    },
    onSent,
    () => {
      const b = findBatch(batchId)!;
      b.recalled = false;
      b.recalls.push({ recalled: false, by: me(), at: nowS() });
    },
  );
}

/** Simulates Custody.initiateTransfer, checks in the same order as the contract. */
export async function demoInitiateTransfer(batchId: string, to: string, onSent: (txHash?: string) => void) {
  await simulate(
    () => {
      const b = mustFind(batchId);
      if (!to || /^0x0+$/.test(to)) throw revert("InvalidAddress");
      if (same(to, me())) throw revert("SelfTransfer");
      if (!same(b.info.currentOwner, me())) throw revert("NotCurrentOwner");
      requireActive(b);
      if (b.pending) throw revert("TransferAlreadyPending");
      if (!transferAllowed(me(), to)) throw revert("TransferNotAllowed");
    },
    onSent,
    () => {
      const at = nowS();
      const [id, b] = findEntry(batchId)!;
      b.pending = { from: me(), to: getAddress(to), at };
      state.log.push({ type: "transfer-started", batchId: id, actors: [me(), getAddress(to)], at });
    },
  );
}

/** Simulates Custody.acceptTransfer. */
export async function demoAcceptTransfer(batchId: string, onSent: (txHash?: string) => void) {
  await simulate(
    () => {
      const b = mustFind(batchId);
      if (!b.pending) throw revert("NoPendingTransfer");
      if (!same(b.pending.to, me())) throw revert("NotPendingReceiver");
      if (!same(b.info.currentOwner, b.pending.from)) throw revert("NotCurrentOwner");
      requireActive(b);
      if (!transferAllowed(b.pending.from, b.pending.to)) throw revert("TransferNotAllowed");
      if (!state.modules.custody) throw revert("NotModule"); // registry.setOwner is onlyModule
    },
    onSent,
    () => {
      const b = findBatch(batchId)!;
      b.pending = undefined;
      b.info.currentOwner = me();
      b.custody.push({ holder: me(), at: nowS() });
    },
  );
}

/** Simulates Custody.cancelTransfer. */
export async function demoCancelTransfer(batchId: string, onSent: (txHash?: string) => void) {
  await simulate(
    () => {
      const b = mustFind(batchId);
      if (!b.pending) throw revert("NoPendingTransfer");
      if (!same(b.pending.from, me())) throw revert("NotPendingSender");
    },
    onSent,
    () => {
      const [id, b] = findEntry(batchId)!;
      state.log.push({ type: "transfer-cancelled", batchId: id, actors: [me(), b.pending!.to], at: nowS() });
      b.pending = undefined;
    },
  );
}

/** Simulates SerialsAndRecall.markSold: the pharmacy that holds the batch, valid serial, not sold yet. */
export async function demoMarkSold(batchId: string, serial: string, onSent: (txHash?: string) => void) {
  await simulate(
    () => {
      const b = mustFind(batchId);
      if (!hasRole(me(), "Pharmacy") || !same(b.info.currentOwner, me())) throw revert("NotAuthorized");
      requireActive(b); // WHO GDP: recalled or expired stock is never supplied
      const s = b.serials[serial];
      if (!s) throw revert("InvalidProof");
      if (s.soldBy) throw revert("SerialAlreadySold");
    },
    onSent,
    () => {
      findBatch(batchId)!.serials[serial] = { soldBy: me(), soldAt: nowS() };
    },
  );
}

/** Simulates AccessControl.grantRole (admin of every role = REGULATOR) and saves the name in the directory. */
export async function demoGrantRole(role: RoleLabel, address: string, org: { name: string; city?: string }, onSent: (txHash?: string) => void) {
  const a = getAddress(address);
  await simulate(
    () => {
      if (!hasRole(me(), "Regulator")) throw revert("AccessControlUnauthorizedAccount");
    },
    onSent,
    () => {
      if (!hasRole(a, role)) {
        state.holders.push({ address: a, role, at: nowS() });
        state.log.push({ type: "role-granted", actors: [me(), a], detail: role, at: nowS() });
      }
      const existing = orgByAddress(a);
      if (existing) Object.assign(existing, { name: org.name || existing.name, city: org.city || existing.city });
      else state.orgs.push({ name: org.name || shortHex(a), address: a, role, city: org.city });
    },
  );
}

/** Simulates AccessControl.revokeRole. */
export async function demoRevokeRole(role: RoleLabel, address: string, onSent: (txHash?: string) => void) {
  await simulate(
    () => {
      if (!hasRole(me(), "Regulator")) throw revert("AccessControlUnauthorizedAccount");
    },
    onSent,
    () => {
      const before = state.holders.length;
      state.holders = state.holders.filter((h) => !(h.role === role && same(h.address, address)));
      if (state.holders.length !== before) state.log.push({ type: "role-revoked", actors: [me(), getAddress(address)], detail: role, at: nowS() });
    },
  );
}

/** Simulates BatchRegistry.setModule (regulator only). */
export async function demoSetModule(module: string, allowed: boolean, onSent: (txHash?: string) => void) {
  await simulate(
    () => {
      if (!hasRole(me(), "Regulator")) throw revert("NotAuthorized");
    },
    onSent,
    () => {
      const isCustody = same(module, DEMO_CONTRACTS.custody);
      state.modules[isCustody ? "custody" : "serials"] = allowed;
      state.log.push({ type: "module", actors: [me(), module], detail: `${isCustody ? "Custody" : "SerialsAndRecall"} ${allowed ? "allowed" : "disabled"}`, at: nowS() });
    },
  );
}

export const SAMPLES: { label: string; tone: "good" | "warn" | "bad"; req: Required<Pick<VerifyRequest, "manufacturer" | "batchNumber">> & { serial: string } }[] = [
  { label: "Genuine box", tone: "good", req: { manufacturer: seed("Helix Pharma"), batchNumber: "AMX-2611-04", serial: "B-001-000118" } },
  { label: "Already sold", tone: "warn", req: { manufacturer: seed("Helix Pharma"), batchNumber: "AMX-2611-04", serial: "B-001-000412" } },
  { label: "Recalled batch", tone: "bad", req: { manufacturer: seed("Nordvale Laboratories"), batchNumber: "PCM-2604-17", serial: "" } },
  { label: "Expired batch", tone: "warn", req: { manufacturer: seed("Aurea Biologics"), batchNumber: "IBU-2310-02", serial: "" } },
  { label: "Unknown serial", tone: "bad", req: { manufacturer: seed("Helix Pharma"), batchNumber: "AMX-2611-04", serial: "B-999-000001" } },
  { label: "Unknown batch", tone: "bad", req: { manufacturer: seed("Helix Pharma"), batchNumber: "AMX-0000-00", serial: "" } },
];

/** Demo batch ids, handy for links (e.g. the "in transit" batch). */
export const DEMO_BATCH_IDS = [...BATCHES.keys()];

const ENUM_LABEL: Record<BatchStatus, string> = { NOT_FOUND: "0 NotFound", GENUINE: "1 Genuine", RECALLED: "2 Recalled", EXPIRED: "3 Expired" };
const statusOf = (b?: DemoBatch): BatchStatus => (!b ? "NOT_FOUND" : b.recalled ? "RECALLED" : b.info.expiryDate < nowS() ? "EXPIRED" : "GENUINE");
const nameOf = (a: string) => orgByAddress(a)?.name;

function detailsOf(batchId: string, b?: DemoBatch): BatchDetails {
  const status = statusOf(b);
  if (!b) return { batchId, status, custody: [], recalls: [], serialsSet: false, soldCount: 0 };
  return {
    batchId,
    status,
    batch: { ...b.info },
    custody: b.custody.map((c, i) => ({ holder: c.holder, role: orgByAddress(c.holder)?.role, kind: i === 0 ? "registered" : "received", at: c.at })),
    pending: b.pending && { ...b.pending },
    recalls: b.recalls.map((r) => ({ ...r })),
    serialsSet: Object.keys(b.serials).length > 0,
    soldCount: Object.values(b.serials).filter((s) => s.soldBy).length,
  };
}

export const demoSource: VerifySource = {
  mode: "demo",
  networkLabel: "Demo data",
  get manufacturers() {
    return state.orgs.filter((o) => hasRole(o.address, "Manufacturer"));
  },
  nameOf,
  directory: () => state.orgs.map((o) => ({ ...o })),

  async verify(req: VerifyRequest, onTrace: (l: TraceLine) => void): Promise<VerifyOutcome> {
    const batchId = req.batchId ?? computeBatchId(req.manufacturer!, req.batchNumber!.trim());
    onTrace({ call: req.batchId ? "batchId (from QR)" : "batchId = keccak256(abi.encode(manufacturer, batchNumber))", value: shortHex(batchId, 10, 6), tone: "neutral" });
    await wait(320);

    const b = findBatch(batchId);
    const status = statusOf(b);
    onTrace({ call: "registry.verifyBatch(batchId)", value: ENUM_LABEL[status], tone: status === "GENUINE" ? "good" : status === "EXPIRED" ? "warn" : "bad" });
    if (!b) return { batchId, status };
    await wait(260);

    onTrace({ call: "registry.getBatch(batchId)", value: `"${b.info.drugName}" · exp ${formatDate(b.info.expiryDate)}`, tone: "neutral" });
    await wait(220);
    const custody = b.custody.map((c) => c.holder);
    onTrace({ call: "custody.getCustodyHistory(batchId)", value: `${custody.length} holder${custody.length > 1 ? "s" : ""}`, tone: "neutral" });

    const out: VerifyOutcome = { batchId, status, batch: { ...b.info }, custody };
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
    out.serialCheck = s
      ? { state: "valid", sold: !!s.soldBy, soldBy: s.soldBy && (nameOf(s.soldBy) ?? shortHex(s.soldBy)), soldOn: s.soldAt ? formatDate(s.soldAt) : undefined }
      : { state: "invalid" };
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
    await wait(350);
    return detailsOf(batchId, findBatch(batchId));
  },

  async listBatches() {
    await wait(350);
    return [...BATCHES.entries()].map(([id, b]) => detailsOf(id, b));
  },

  async activity() {
    await wait(300);
    const out: ActivityEvent[] = state.log.map((e) => ({ ...e }));
    for (const [id, b] of BATCHES) {
      out.push({ type: "registered", batchId: id, actors: [b.info.manufacturer], at: b.custody[0].at, detail: `${b.info.drugName} · ${b.info.batchNumber}` });
      if (b.serialsAt) out.push({ type: "serials", batchId: id, actors: [b.info.manufacturer], at: b.serialsAt, detail: `${Object.keys(b.serials).length} serials` });
      b.custody.slice(1).forEach((c, i) => out.push({ type: "transfer-accepted", batchId: id, actors: [c.holder, b.custody[i].holder], at: c.at }));
      b.recalls.forEach((r) => out.push({ type: r.recalled ? "recalled" : "unrecalled", batchId: id, actors: [r.by], at: r.at }));
      Object.entries(b.serials).forEach(([serial, s]) => s.soldBy && out.push({ type: "sold", batchId: id, actors: [s.soldBy], at: s.soldAt, detail: serial }));
    }
    return out.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  },

  async roleHolders() {
    await wait(250);
    return state.holders.map((h) => ({ ...h }));
  },

  async system() {
    await wait(250);
    return {
      registry: DEMO_CONTRACTS.registry,
      modules: [
        { name: "Custody" as const, address: DEMO_CONTRACTS.custody, allowed: state.modules.custody },
        { name: "SerialsAndRecall" as const, address: DEMO_CONTRACTS.serials, allowed: state.modules.serials },
      ],
    };
  },
};
