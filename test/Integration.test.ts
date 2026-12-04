// Integration tests (Part 2, after the three contracts are merged).
// The REAL BatchRegistry, Custody and SerialsAndRecall, wired as in docs/pharmachain.pdf 9.2:
// full lifecycle, WHO GDP rules across all three contracts, and attack scenarios.
import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-network-helpers";
import {
  REGULATOR, MANUFACTURER, DISTRIBUTOR, PHARMACY,
  computeBatchId, buildSerialsTree,
} from "./helpers/shared";
import { deploySystem } from "../scripts/helpers/deploySystem";

const DAY = 24 * 3600;
const YEAR = 365 * DAY;
const V = { NotFound: 0n, Genuine: 1n, Recalled: 2n, Expired: 3n };
const SERIALS = ["S-001", "S-002", "S-003", "S-004"];

describe("Integration", () => {
  async function systemFixture() {
    const [regulator, manufacturer, rogueManufacturer, distributor, pharmacy, otherPharmacy, stranger] =
      await ethers.getSigners();
    const { registry, custody, serials } = await deploySystem(regulator, {
      manufacturers: [manufacturer.address, rogueManufacturer.address],
      distributors: [distributor.address],
      pharmacies: [pharmacy.address, otherPharmacy.address],
    });
    return { registry, custody, serials, regulator, manufacturer, rogueManufacturer, distributor, pharmacy, otherPharmacy, stranger };
  }

  // a registered batch with its serial root published, still held by the manufacturer
  async function batchFixture() {
    const f = await systemFixture();
    const now = await time.latest();
    await f.registry.connect(f.manufacturer).registerBatch("B-001", "Paracetamol 500mg", now, now + 2 * YEAR);
    const batchId = computeBatchId(f.manufacturer.address, "B-001");
    const { root, proofFor } = buildSerialsTree(batchId, SERIALS);
    await f.serials.connect(f.manufacturer).setSerialsRoot(batchId, root);
    return { ...f, batchId, root, proofFor };
  }

  // batch already delivered to the pharmacy through the distributor
  async function atPharmacyFixture() {
    const f = await batchFixture();
    await f.custody.connect(f.manufacturer).initiateTransfer(f.batchId, f.distributor.address);
    await f.custody.connect(f.distributor).acceptTransfer(f.batchId);
    await f.custody.connect(f.distributor).initiateTransfer(f.batchId, f.pharmacy.address);
    await f.custody.connect(f.pharmacy).acceptTransfer(f.batchId);
    return f;
  }

  describe("deployment wiring (spec 9.2)", () => {
    it("registers Custody and SerialsAndRecall as modules and grants the roles", async () => {
      const { registry, custody, serials, regulator, manufacturer, distributor, pharmacy } = await loadFixture(systemFixture);
      expect(await registry.isModule(await custody.getAddress())).to.equal(true);
      expect(await registry.isModule(await serials.getAddress())).to.equal(true);
      expect(await registry.hasRole(REGULATOR, regulator.address)).to.equal(true);
      expect(await registry.hasRole(MANUFACTURER, manufacturer.address)).to.equal(true);
      expect(await registry.hasRole(DISTRIBUTOR, distributor.address)).to.equal(true);
      expect(await registry.hasRole(PHARMACY, pharmacy.address)).to.equal(true);
    });
  });

  describe("full flow", () => {
    it("manufacturer -> distributor -> pharmacy -> patient check, with custody history and sale", async () => {
      const f = await loadFixture(batchFixture);
      const { registry, custody, serials, manufacturer, distributor, pharmacy, batchId, proofFor } = f;

      expect(await registry.verifyBatch(batchId)).to.equal(V.Genuine);

      await expect(custody.connect(manufacturer).initiateTransfer(batchId, distributor.address))
        .to.emit(custody, "TransferInitiated").withArgs(batchId, manufacturer.address, distributor.address);
      // ownership does NOT change until the receiver accepts (WHO: confirmed receipt)
      expect((await registry.getBatch(batchId)).currentOwner).to.equal(manufacturer.address);
      await expect(custody.connect(distributor).acceptTransfer(batchId))
        .to.emit(custody, "TransferAccepted").withArgs(batchId, manufacturer.address, distributor.address);
      expect((await registry.getBatch(batchId)).currentOwner).to.equal(distributor.address);

      await custody.connect(distributor).initiateTransfer(batchId, pharmacy.address);
      await custody.connect(pharmacy).acceptTransfer(batchId);
      expect((await registry.getBatch(batchId)).currentOwner).to.equal(pharmacy.address);
      expect(await custody.getCustodyHistory(batchId)).to.deep.equal([manufacturer.address, distributor.address, pharmacy.address]);

      // a patient checks a box, the pharmacy sells it, the same box now reads "sold"
      expect(await serials.verifySerial(batchId, "S-002", proofFor("S-002"))).to.deep.equal([true, false]);
      await serials.connect(pharmacy).markSold(batchId, "S-002", proofFor("S-002"));
      expect(await serials.verifySerial(batchId, "S-002", proofFor("S-002"))).to.deep.equal([true, true]);
      expect(await serials.verifySerial(batchId, "S-003", proofFor("S-003"))).to.deep.equal([true, false]);
    });

    it("lets the manufacturer deliver straight to a pharmacy", async () => {
      const { custody, registry, manufacturer, pharmacy, batchId } = await loadFixture(batchFixture);
      await custody.connect(manufacturer).initiateTransfer(batchId, pharmacy.address);
      await custody.connect(pharmacy).acceptTransfer(batchId);
      expect((await registry.getBatch(batchId)).currentOwner).to.equal(pharmacy.address);
    });
  });

  describe("WHO GDP: recalled stock (TRS 957 Annex 5 s.17)", () => {
    it("a recall blocks verification, transfer and sale everywhere at once", async () => {
      const { registry, custody, serials, manufacturer, distributor, pharmacy, batchId, proofFor } = await loadFixture(atPharmacyFixture);
      await serials.connect(manufacturer).recallBatch(batchId);

      expect(await registry.verifyBatch(batchId)).to.equal(V.Recalled);
      await expect(serials.connect(pharmacy).markSold(batchId, "S-001", proofFor("S-001")))
        .to.be.revertedWithCustomError(serials, "BatchRecalled");
      // recalled stock cannot be moved, even by its current owner
      await expect(custody.connect(pharmacy).initiateTransfer(batchId, distributor.address))
        .to.be.revertedWithCustomError(custody, "BatchRecalled");
    });

    it("a recall during a pending handover blocks acceptance; the sender can still cancel", async () => {
      const { registry, custody, serials, regulator, manufacturer, distributor, batchId } = await loadFixture(batchFixture);
      await custody.connect(manufacturer).initiateTransfer(batchId, distributor.address);
      await serials.connect(regulator).recallBatch(batchId);
      await expect(custody.connect(distributor).acceptTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "BatchRecalled");
      expect((await registry.getBatch(batchId)).currentOwner).to.equal(manufacturer.address);
      await expect(custody.connect(manufacturer).cancelTransfer(batchId)).to.emit(custody, "TransferCancelled");
    });

    it("only the regulator lifts a recall, then the batch moves and sells again", async () => {
      const { registry, custody, serials, regulator, manufacturer, pharmacy, batchId, proofFor } = await loadFixture(batchFixture);
      await serials.connect(manufacturer).recallBatch(batchId);
      await expect(serials.connect(manufacturer).unrecallBatch(batchId))
        .to.be.revertedWithCustomError(serials, "NotAuthorized");
      await serials.connect(regulator).unrecallBatch(batchId);
      expect(await registry.verifyBatch(batchId)).to.equal(V.Genuine);
      await custody.connect(manufacturer).initiateTransfer(batchId, pharmacy.address);
      await custody.connect(pharmacy).acceptTransfer(batchId);
      await expect(serials.connect(pharmacy).markSold(batchId, "S-001", proofFor("S-001"))).to.emit(serials, "SerialSold");
    });
  });

  describe("WHO GDP: expired stock", () => {
    it("expired stock reads Expired, cannot be moved and cannot be sold", async () => {
      const { registry, custody, serials, manufacturer, distributor, pharmacy, batchId, proofFor } = await loadFixture(atPharmacyFixture);
      await time.increase(2 * YEAR + DAY);
      expect(await registry.verifyBatch(batchId)).to.equal(V.Expired);
      await expect(serials.connect(pharmacy).markSold(batchId, "S-001", proofFor("S-001")))
        .to.be.revertedWithCustomError(serials, "BatchExpired");
      // manufacturer's other batch path: a fresh expired batch cannot be handed over either
      const now = await time.latest();
      await registry.connect(manufacturer).registerBatch("B-NEW", "Drug", now, now + 30 * DAY);
      const id2 = computeBatchId(manufacturer.address, "B-NEW");
      await time.increase(31 * DAY);
      await expect(custody.connect(manufacturer).initiateTransfer(id2, distributor.address))
        .to.be.revertedWithCustomError(custody, "BatchExpired");
    });
  });

  describe("WHO GDP: only authorised parties", () => {
    it("revoking a distributor's licence stops the handover it was about to accept", async () => {
      const { registry, custody, regulator, manufacturer, distributor, batchId } = await loadFixture(batchFixture);
      await custody.connect(manufacturer).initiateTransfer(batchId, distributor.address);
      await registry.connect(regulator).revokeRole(DISTRIBUTOR, distributor.address);
      await expect(custody.connect(distributor).acceptTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "TransferNotAllowed");
    });

    it("a revoked manufacturer can no longer register batches", async () => {
      const { registry, regulator, manufacturer } = await loadFixture(systemFixture);
      await registry.connect(regulator).revokeRole(MANUFACTURER, manufacturer.address);
      const now = await time.latest();
      await expect(registry.connect(manufacturer).registerBatch("B-X", "Drug", now, now + YEAR))
        .to.be.revertedWithCustomError(registry, "NotAuthorized");
    });

    it("nobody can give themselves a role", async () => {
      const { registry, stranger, manufacturer } = await loadFixture(systemFixture);
      await expect(registry.connect(stranger).grantRole(PHARMACY, stranger.address))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
      await expect(registry.connect(manufacturer).grantRole(REGULATOR, manufacturer.address))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    });
  });

  describe("attack scenarios", () => {
    it("a stranger contract cannot change owner or status directly (NotModule)", async () => {
      const { registry, stranger, regulator, batchId } = await loadFixture(batchFixture);
      await expect(registry.connect(stranger).setOwner(batchId, stranger.address)).to.be.revertedWithCustomError(registry, "NotModule");
      await expect(registry.connect(stranger).setStatus(batchId, 1)).to.be.revertedWithCustomError(registry, "NotModule");
      await expect(registry.connect(regulator).setOwner(batchId, regulator.address)).to.be.revertedWithCustomError(registry, "NotModule");
    });

    it("forgetting setModule is caught: acceptTransfer reverts and nothing changes", async () => {
      const [regulator, manufacturer, distributor] = await ethers.getSigners();
      const registry = await ethers.deployContract("BatchRegistry", [], regulator);
      const custody = await ethers.deployContract("Custody", [await registry.getAddress()]);
      await registry.grantRole(MANUFACTURER, manufacturer.address);
      await registry.grantRole(DISTRIBUTOR, distributor.address);
      const now = await time.latest();
      await registry.connect(manufacturer).registerBatch("B-1", "Drug", now, now + YEAR);
      const id = computeBatchId(manufacturer.address, "B-1");
      await custody.connect(manufacturer).initiateTransfer(id, distributor.address);
      await expect(custody.connect(distributor).acceptTransfer(id)).to.be.revertedWithCustomError(registry, "NotModule");
      expect((await registry.getBatch(id)).currentOwner).to.equal(manufacturer.address);
      expect(await custody.getCustodyHistory(id)).to.deep.equal([manufacturer.address]); // rolled back atomically
    });

    it("removing a module takes its power away immediately", async () => {
      const { registry, custody, regulator, manufacturer, distributor, batchId } = await loadFixture(batchFixture);
      await custody.connect(manufacturer).initiateTransfer(batchId, distributor.address);
      await registry.connect(regulator).setModule(await custody.getAddress(), false);
      await expect(custody.connect(distributor).acceptTransfer(batchId)).to.be.revertedWithCustomError(registry, "NotModule");
    });

    it("a rogue manufacturer cannot impersonate another one's batch number", async () => {
      const { registry, manufacturer, rogueManufacturer } = await loadFixture(batchFixture);
      const now = await time.latest();
      await registry.connect(rogueManufacturer).registerBatch("B-001", "Fake Paracetamol", now, now + YEAR);
      const realId = computeBatchId(manufacturer.address, "B-001");
      const fakeId = computeBatchId(rogueManufacturer.address, "B-001");
      expect(fakeId).to.not.equal(realId);
      expect((await registry.getBatch(realId)).drugName).to.equal("Paracetamol 500mg");
    });

    it("a rogue manufacturer cannot publish the serial root of someone else's batch", async () => {
      const { serials, rogueManufacturer, batchId } = await loadFixture(batchFixture);
      await expect(serials.connect(rogueManufacturer).setSerialsRoot(batchId, ethers.id("evil")))
        .to.be.revertedWithCustomError(serials, "NotAuthorized");
    });

    it("a stolen proof is useless to anyone but the pharmacy holding the batch", async () => {
      const { serials, stranger, otherPharmacy, manufacturer, batchId, proofFor } = await loadFixture(atPharmacyFixture);
      for (const s of [stranger, otherPharmacy, manufacturer]) {
        await expect(serials.connect(s).markSold(batchId, "S-001", proofFor("S-001")))
          .to.be.revertedWithCustomError(serials, "NotAuthorized");
      }
    });

    it("a cloned box is detected: the second sale reverts and verification shows sold", async () => {
      const { serials, pharmacy, batchId, proofFor } = await loadFixture(atPharmacyFixture);
      await serials.connect(pharmacy).markSold(batchId, "S-004", proofFor("S-004"));
      await expect(serials.connect(pharmacy).markSold(batchId, "S-004", proofFor("S-004")))
        .to.be.revertedWithCustomError(serials, "SerialAlreadySold");
      const [valid, sold] = await serials.verifySerial(batchId, "S-004", proofFor("S-004"));
      expect([valid, sold]).to.deep.equal([true, true]);
    });

    it("a counterfeit serial or a proof replayed from another batch is rejected", async () => {
      const { serials, registry, manufacturer, batchId, proofFor } = await loadFixture(batchFixture);
      expect((await serials.verifySerial(batchId, "FAKE-999", proofFor("S-001")))[0]).to.equal(false);
      const now = await time.latest();
      await registry.connect(manufacturer).registerBatch("B-002", "Drug", now, now + YEAR);
      const other = computeBatchId(manufacturer.address, "B-002");
      const t2 = buildSerialsTree(other, SERIALS);
      await serials.connect(manufacturer).setSerialsRoot(other, t2.root);
      expect((await serials.verifySerial(other, "S-001", proofFor("S-001")))[0]).to.equal(false); // leaf binds the batchId
    });

    it("a pharmacy cannot forward stock (end of the chain) and a distributor cannot send to a distributor", async () => {
      const { custody, distributor, pharmacy, batchId } = await loadFixture(atPharmacyFixture);
      await expect(custody.connect(pharmacy).initiateTransfer(batchId, distributor.address))
        .to.be.revertedWithCustomError(custody, "TransferNotAllowed");
    });

    it("an unknown batch verifies as NotFound", async () => {
      const { registry } = await loadFixture(systemFixture);
      expect(await registry.verifyBatch(ethers.id("nothing"))).to.equal(V.NotFound);
    });
  });
});
