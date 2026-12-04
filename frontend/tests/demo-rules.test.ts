import { beforeAll, describe, expect, it, vi } from "vitest";
import { computeBatchId } from "../src/lib/batch";

/**
 * The demo simulates every write with the same checks as the contracts (Custody.sol,
 * SerialsAndRecall.sol, BatchRegistry.sol). Each test switches organisation like the account
 * menu does (stored in sessionStorage, then the module is loaded again = a page reload).
 */
const ORG = {
  helix: "0x7a3f1c9e5b2d4a6f8e0c1b3d5f7a9c2e4b6d8f01",
  nordvale: "0x2b8e4d6f0a1c3e5b7d9f1a3c5e7b9d0f2a4c6e81",
  atlas: "0x4d6f8a0c2e4b6d8f1a3c5e7b9d0f2a4c6e8b1d31",
  centrale: "0x6e8b0d2f4a6c8e1b3d5f7a9c2e4b6d8f0a1c3e51",
  port: "0x8f0a2c4e6b8d0f1a3c5e7b9d2f4a6c8e0b1d3f71",
  regulator: "0x1c3e5a7b9d0f2a4c6e8b1d3f5a7c9e0b2d4f6a91",
};
const id = (m: string, n: string) => computeBatchId(m, n);
const CIP = id(ORG.helix, "CIP-2611-09"); // held by Helix
const AMX4 = id(ORG.helix, "AMX-2611-04"); // held by Pharmacie Centrale, serials published
const AMX5 = id(ORG.helix, "AMX-2611-05"); // Atlas, pending to Pharmacie du Port
const PCM = id(ORG.nordvale, "PCM-2604-17"); // recalled, held by Atlas
const IBU = id("0x9c1e3a5b7d9f0b2d4f6a8c0e1b3d5f7a9c2e4b61", "IBU-2310-02"); // expired, held by Pharmacie Centrale

async function as(who: keyof typeof ORG) {
  sessionStorage.setItem("pc-demo-actor", ORG[who]);
  vi.resetModules();
  return import("../src/lib/demo");
}
/** Runs a simulated transaction to the end (its fake wallet and mining delays) and returns its outcome. */
async function run(p: Promise<unknown>): Promise<string> {
  const out = p.then(
    () => "ok",
    (e: { revert?: { name?: string } }) => e?.revert?.name ?? String(e),
  );
  await vi.runAllTimersAsync();
  return out;
}
const sent = () => {};
/** Reads also wait a little (simulated network): advance the fake clock for them too. */
async function read<T>(p: Promise<T>): Promise<T> {
  await vi.runAllTimersAsync();
  return p;
}

beforeAll(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  Object.defineProperty(window, "location", { value: { ...window.location, reload: () => {} }, writable: true });
});

describe("registerBatch", () => {
  it("only a manufacturer can register", async () => {
    const d = await as("atlas");
    expect(await run(d.demoRegisterBatch({ batchNumber: "X-1", drugName: "Test", manufactureDate: 1, expiryDate: 2 }, sent))).toBe("NotAuthorized");
  });
  it("checks dates and duplicates", async () => {
    const d = await as("helix");
    expect(await run(d.demoRegisterBatch({ batchNumber: "X-1", drugName: "Test", manufactureDate: 5, expiryDate: 5 }, sent))).toBe("InvalidDates");
    expect(await run(d.demoRegisterBatch({ batchNumber: "CIP-2611-09", drugName: "Test", manufactureDate: 1, expiryDate: 9e9 }, sent))).toBe("BatchAlreadyExists");
    expect(await run(d.demoRegisterBatch({ batchNumber: "NEW-1", drugName: "Test", manufactureDate: 1, expiryDate: 9e9 }, sent))).toBe("ok");
    expect(await read(d.demoSource.batchExists(id(ORG.helix, "NEW-1")))).toBe(true);
  });
});

describe("Custody: two-step transfer", () => {
  it("initiateTransfer checks in the contract order", async () => {
    const d = await as("helix");
    expect(await run(d.demoInitiateTransfer(CIP, ORG.helix, sent))).toBe("SelfTransfer");
    expect(await run(d.demoInitiateTransfer(AMX4, ORG.atlas, sent))).toBe("NotCurrentOwner");
    expect(await run(d.demoInitiateTransfer(CIP, ORG.nordvale, sent))).toBe("TransferNotAllowed"); // manufacturer → manufacturer
    expect(await run(d.demoInitiateTransfer("0x" + "00".repeat(32), ORG.atlas, sent))).toBe("BatchNotFound");
    expect(await run(d.demoInitiateTransfer(CIP, ORG.atlas, sent))).toBe("ok");
    expect(await run(d.demoInitiateTransfer(CIP, ORG.centrale, sent))).toBe("TransferAlreadyPending");
  });
  it("recalled and expired batches cannot move", async () => {
    let d = await as("atlas");
    expect(await run(d.demoInitiateTransfer(PCM, ORG.centrale, sent))).toBe("BatchRecalled");
    d = await as("centrale");
    expect(await run(d.demoInitiateTransfer(IBU, ORG.port, sent))).toBe("BatchExpired");
  });
  it("only the receiver accepts, only the sender cancels", async () => {
    let d = await as("centrale");
    expect(await run(d.demoAcceptTransfer(CIP, sent))).toBe("NotPendingReceiver");
    expect(await run(d.demoCancelTransfer(CIP, sent))).toBe("NotPendingSender");
    d = await as("atlas");
    expect(await run(d.demoAcceptTransfer(CIP, sent))).toBe("ok");
    expect((await read(d.demoSource.details(CIP))).batch!.currentOwner.toLowerCase()).toBe(ORG.atlas);
    expect(await run(d.demoAcceptTransfer(CIP, sent))).toBe("NoPendingTransfer");
  });
  it("distributor → pharmacy only; pharmacy is the last owner", async () => {
    let d = await as("atlas");
    expect(await run(d.demoInitiateTransfer(CIP, ORG.helix, sent))).toBe("TransferNotAllowed");
    expect(await run(d.demoCancelTransfer(AMX5, sent))).toBe("ok");
    d = await as("centrale");
    expect(await run(d.demoInitiateTransfer(AMX4, ORG.atlas, sent))).toBe("TransferNotAllowed");
  });
});

describe("markSold (Dispense)", () => {
  it("only the pharmacy holding the batch, valid serial, once", async () => {
    let d = await as("port");
    expect(await run(d.demoMarkSold(AMX4, "B-001-000118", sent))).toBe("NotAuthorized");
    d = await as("centrale");
    expect(await run(d.demoMarkSold(AMX4, "B-999-000001", sent))).toBe("InvalidProof");
    expect(await run(d.demoMarkSold(AMX4, "B-001-000118", sent))).toBe("ok");
    expect(await run(d.demoMarkSold(AMX4, "B-001-000118", sent))).toBe("SerialAlreadySold");
    const v = await read(d.demoSource.verify({ batchId: AMX4, serial: "B-001-000118" }, () => {}));
    expect(v.serialCheck).toMatchObject({ state: "valid", sold: true, soldBy: "Pharmacie Centrale" });
  });
});

describe("recalls", () => {
  it("manufacturer recalls its own batch only; the regulator lifts it", async () => {
    let d = await as("helix");
    expect(await run(d.demoRecall(PCM, sent))).toBe("NotAuthorized"); // Nordvale's batch
    expect(await run(d.demoRecall(AMX4, sent))).toBe("ok");
    expect((await read(d.demoSource.details(AMX4))).status).toBe("RECALLED");
    expect(await run(d.demoUnrecall(AMX4, sent))).toBe("NotAuthorized");
    d = await as("regulator");
    expect(await run(d.demoUnrecall(AMX4, sent))).toBe("ok");
    expect((await read(d.demoSource.details(AMX4))).status).toBe("GENUINE");
    const recalls = (await read(d.demoSource.details(AMX4))).recalls.map((r) => r.recalled);
    expect(recalls).toEqual([true, false]);
  });
});

describe("WHO GDP rules shared by all three contracts", () => {
  it("registerBatch rejects empty names, future manufacture dates and already-expired batches", async () => {
    const d = await as("helix");
    const now = Math.floor(Date.now() / 1000);
    expect(await run(d.demoRegisterBatch({ batchNumber: "", drugName: "Test", manufactureDate: 1, expiryDate: 9e9 }, sent))).toBe("EmptyField");
    expect(await run(d.demoRegisterBatch({ batchNumber: "W-1", drugName: " ", manufactureDate: 1, expiryDate: 9e9 }, sent))).toBe("EmptyField");
    expect(await run(d.demoRegisterBatch({ batchNumber: "W-1", drugName: "Test", manufactureDate: now + 9e5, expiryDate: now + 9e6 }, sent))).toBe("InvalidDates");
    expect(await run(d.demoRegisterBatch({ batchNumber: "W-1", drugName: "Test", manufactureDate: 1, expiryDate: 2 }, sent))).toBe("BatchExpired");
  });
  it("recalled and expired stock cannot be sold", async () => {
    let d = await as("helix");
    expect(await run(d.demoRecall(AMX4, sent))).toBe("ok");
    d = await as("centrale");
    expect(await run(d.demoMarkSold(AMX4, "B-001-000119", sent))).toBe("BatchRecalled");
    expect(await run(d.demoMarkSold(IBU, "B-001-000119", sent))).toBe("BatchExpired");
  });
  it("a recall cannot be repeated and only a recalled batch can be lifted", async () => {
    let d = await as("helix");
    expect(await run(d.demoRecall(AMX4, sent))).toBe("AlreadyRecalled"); // recalled by the previous test
    d = await as("regulator");
    expect(await run(d.demoUnrecall(AMX4, sent))).toBe("ok");
    expect(await run(d.demoUnrecall(AMX4, sent))).toBe("NotRecalled");
  });
});

describe("roles and modules (regulator)", () => {
  const NEW = "0xabcdef01219ab540356cbb839cbe05303d7705fa";
  it("only the regulator grants roles; the new organisation can then act", async () => {
    let d = await as("helix");
    expect(await run(d.demoGrantRole("Pharmacy", NEW, { name: "Pharmacie El Amel" }, sent))).toBe("AccessControlUnauthorizedAccount");
    d = await as("regulator");
    expect(await run(d.demoGrantRole("Pharmacy", NEW, { name: "Pharmacie El Amel", city: "Tizi Ouzou" }, sent))).toBe("ok");
    expect((await read(d.demoSource.roleHolders())).some((h) => h.address.toLowerCase() === NEW && h.role === "Pharmacy")).toBe(true);
    expect(d.demoActors().some((a) => a.name === "Pharmacie El Amel")).toBe(true);
    expect(await run(d.demoRevokeRole("Pharmacy", NEW, sent))).toBe("ok");
    expect((await read(d.demoSource.roleHolders())).some((h) => h.address.toLowerCase() === NEW)).toBe(false);
  });
  it("a disabled module blocks the registry writes (NotModule)", async () => {
    let d = await as("regulator");
    const custody = (await read(d.demoSource.system())).modules.find((m) => m.name === "Custody")!;
    expect(await run(d.demoSetModule(custody.address, false, sent))).toBe("ok");
    d = await as("helix");
    expect(await run(d.demoInitiateTransfer(id(ORG.helix, "NEW-1"), ORG.atlas, sent))).toBe("ok"); // does not write the registry
    d = await as("atlas");
    expect(await run(d.demoAcceptTransfer(id(ORG.helix, "NEW-1"), sent))).toBe("NotModule");
    d = await as("regulator");
    expect(await run(d.demoSetModule(custody.address, true, sent))).toBe("ok");
    d = await as("atlas");
    expect(await run(d.demoAcceptTransfer(id(ORG.helix, "NEW-1"), sent))).toBe("ok");
  });
});

describe("activity log", () => {
  it("records every action, newest first", async () => {
    const d = await as("regulator");
    const events = await (async () => {
      const p = d.demoSource.activity();
      await vi.runAllTimersAsync();
      return p;
    })();
    const types = new Set(events.map((e) => e.type));
    for (const t of ["registered", "serials", "transfer-started", "transfer-accepted", "transfer-cancelled", "sold", "recalled", "unrecalled", "role-granted", "role-revoked", "module"]) expect(types).toContain(t);
    const times = events.map((e) => e.at ?? 0);
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });
});
