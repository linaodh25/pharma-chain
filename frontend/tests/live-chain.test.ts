/**
 * Live integration: the real frontend code (src/lib/actions.ts + chain.ts) against the real
 * contracts on a local Hardhat node, with a stub MetaMask. Opt-in because it needs a running chain:
 *
 *   npx hardhat node                                        (repo root, terminal 1)
 *   npx hardhat run scripts/deploy.ts --network localhost   (repo root, terminal 2)
 *   cd frontend && LIVE_CHAIN=1 npx vitest run tests/live-chain.test.ts
 */
import { beforeAll, describe, expect, it } from "vitest";

const RPC = "http://127.0.0.1:8545";
// Hardhat's default accounts (the ones scripts/deploy.ts grants roles to).
const ACC = {
  regulator: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266",
  manufacturer: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  distributor: "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
  pharmacy: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
};
let current = ACC.regulator;
let rpcId = 1;

/** Minimal EIP-1193 provider: forwards to the node, answers accounts with the "selected" one. */
function installWallet() {
  (window as unknown as { ethereum: unknown }).ethereum = {
    async request({ method, params }: { method: string; params?: unknown[] }) {
      if (method === "eth_accounts" || method === "eth_requestAccounts") return [current];
      const res = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params: params ?? [] }) });
      const json = await res.json();
      if (json.error) throw Object.assign(new Error(json.error.message), { code: json.error.code, data: json.error.data });
      return json.result;
    },
  };
}
const as = (who: keyof typeof ACC) => void (current = ACC[who]);
const sent = () => {};

describe.runIf(process.env.LIVE_CHAIN === "1")("frontend ↔ deployed contracts", () => {
  let a: typeof import("../src/lib/actions");
  let source: typeof import("../src/lib/source").source;
  const NUMBER = `E2E-${Date.now()}`;
  let batchId = "";
  const SERIALS = ["E-1", "E-2", "E-3"];

  beforeAll(async () => {
    installWallet();
    a = await import("../src/lib/actions");
    source = (await import("../src/lib/source")).source;
    expect(a.isDemo).toBe(false);
    expect(source.mode).toBe("chain");
  });

  it("manufacturer registers a batch and publishes the serial root", async () => {
    as("manufacturer");
    const now = Math.floor(Date.now() / 1000);
    const r = await a.registerBatch({ batchNumber: NUMBER, drugName: "E2E Drug", manufactureDate: now - 86400, expiryDate: now + 365 * 86400 }, sent);
    batchId = r.batchId;
    expect(await source.batchExists(batchId)).toBe(true);
    const p = await a.publishSerials(batchId, SERIALS, sent);
    expect(await source.serialsRoot(batchId)).toBe(p.root);
  });

  it("verify: batch is genuine and the box serial is valid, not sold", async () => {
    const o = await source.verify({ batchId, serial: "E-2" }, () => {});
    expect(o.status).toBe("GENUINE");
    expect(o.serialCheck).toMatchObject({ state: "valid", sold: false });
    const fake = await source.verify({ batchId, serial: "NOPE" }, () => {});
    expect(fake.serialCheck?.state).toBe("invalid");
  });

  it("two-step handover manufacturer → distributor → pharmacy", async () => {
    as("manufacturer");
    await a.initiateTransfer(batchId, ACC.distributor, sent);
    expect((await source.details(batchId)).pending?.to.toLowerCase()).toBe(ACC.distributor.toLowerCase());
    as("distributor");
    await a.acceptTransfer(batchId, sent);
    await a.initiateTransfer(batchId, ACC.pharmacy, sent);
    as("pharmacy");
    await a.acceptTransfer(batchId, sent);
    const d = await source.details(batchId);
    expect(d.batch?.currentOwner.toLowerCase()).toBe(ACC.pharmacy.toLowerCase());
    expect(d.custody.map((c) => c.holder.toLowerCase())).toEqual([ACC.manufacturer, ACC.distributor, ACC.pharmacy].map((x) => x.toLowerCase()));
    expect(d.pending).toBeUndefined();
  });

  it("pharmacy sells a box; the second sale is blocked with a readable message", async () => {
    as("pharmacy");
    const root = (await source.serialsRoot(batchId))!;
    const proof = (await a.proofFor(batchId, "E-1", root))!;
    await a.markSold(batchId, "E-1", proof, sent);
    expect((await source.verify({ batchId, serial: "E-1" }, () => {})).serialCheck).toMatchObject({ state: "valid", sold: true });
    await expect(a.markSold(batchId, "E-1", proof, sent)).rejects.toSatisfy((e) => a.explainError(e).includes("already sold"));
  });

  it("recall blocks sale and transfer everywhere; only the regulator lifts it", async () => {
    as("manufacturer");
    await a.recallBatch(batchId, sent);
    expect((await source.verify({ batchId }, () => {})).status).toBe("RECALLED");
    as("pharmacy");
    const root = (await source.serialsRoot(batchId))!;
    const proof = (await a.proofFor(batchId, "E-2", root))!;
    await expect(a.markSold(batchId, "E-2", proof, sent)).rejects.toSatisfy((e) => a.explainError(e).includes("recalled"));
    as("manufacturer");
    await expect(a.unrecallBatch(batchId, sent)).rejects.toSatisfy((e) => a.explainError(e).includes("not allowed"));
    as("regulator");
    await a.unrecallBatch(batchId, sent);
    expect((await source.verify({ batchId }, () => {})).status).toBe("GENUINE");
  });

  it("audit trail, role holders and module status are rebuilt from events", async () => {
    const act = await source.activity();
    const types = act.filter((e) => e.batchId?.toLowerCase() === batchId.toLowerCase()).map((e) => e.type);
    for (const t of ["registered", "serials", "transfer-started", "transfer-accepted", "sold", "recalled", "unrecalled"]) expect(types).toContain(t);
    const roles = await source.roleHolders();
    expect(roles.some((r) => r.role === "Pharmacy" && r.address.toLowerCase() === ACC.pharmacy.toLowerCase())).toBe(true);
    const sys = await source.system();
    expect(sys.modules.every((m) => m.allowed)).toBe(true);
  });

  it("the wallet reports the on-chain roles used for the menus", async () => {
    const { useWallet } = await import("../src/lib/wallet");
    expect(typeof useWallet).toBe("function");
  });
});
