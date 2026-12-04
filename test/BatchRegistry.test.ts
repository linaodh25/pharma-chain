// PART 1 tests: BatchRegistry
// What to test: docs/pharmachain.pdf, Section 6 ("Tests to write").
import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { anyValue } from "@nomicfoundation/hardhat-chai-matchers/withArgs";
import {
  REGULATOR,
  MANUFACTURER,
  DISTRIBUTOR,
  PHARMACY,
  computeBatchId,
} from "./helpers/shared";

// Mirrors the enums in Shared.sol
const Status = { Active: 0n, Recalled: 1n };
const VerifyResult = { NotFound: 0n, Genuine: 1n, Recalled: 2n, Expired: 3n };

const DAY = 24 * 60 * 60;
const YEAR = 365 * DAY;

describe("BatchRegistry", () => {
  async function deployFixture() {
    const [regulator, manufacturer, manufacturer2, distributor, pharmacy, module, stranger] =
      await ethers.getSigners();

    const registry = await ethers.deployContract("BatchRegistry", [], regulator);
    await registry.waitForDeployment();

    await registry.connect(regulator).grantRole(MANUFACTURER, manufacturer.address);
    await registry.connect(regulator).grantRole(MANUFACTURER, manufacturer2.address);
    await registry.connect(regulator).grantRole(DISTRIBUTOR, distributor.address);
    await registry.connect(regulator).grantRole(PHARMACY, pharmacy.address);

    const now = BigInt(await time.latest());
    const mfgDate = now;
    const expDate = now + BigInt(2 * YEAR);

    return {
      registry,
      regulator,
      manufacturer,
      manufacturer2,
      distributor,
      pharmacy,
      module,
      stranger,
      mfgDate,
      expDate,
    };
  }

  // Deploys, registers one batch "B-001" and registers `module` as a module.
  async function batchFixture() {
    const f = await deployFixture();
    const { registry, regulator, manufacturer, module, mfgDate, expDate } = f;
    await registry
      .connect(manufacturer)
      .registerBatch("B-001", "Paracetamol 500mg", mfgDate, expDate);
    await registry.connect(regulator).setModule(module.address, true);
    const batchId = computeBatchId(manufacturer.address, "B-001");
    return { ...f, batchId };
  }

  // ------------------------------------------------------------------ deployment & roles

  describe("Deployment and roles", () => {
    it("gives the deployer the REGULATOR role", async () => {
      const { registry, regulator, stranger } = await loadFixture(deployFixture);
      expect(await registry.hasRole(REGULATOR, regulator.address)).to.equal(true);
      expect(await registry.hasRole(REGULATOR, stranger.address)).to.equal(false);
    });

    it("makes REGULATOR the admin of every role", async () => {
      const { registry } = await loadFixture(deployFixture);
      for (const role of [REGULATOR, MANUFACTURER, DISTRIBUTOR, PHARMACY]) {
        expect(await registry.getRoleAdmin(role)).to.equal(REGULATOR);
      }
    });

    it("lets REGULATOR grant roles", async () => {
      const { registry, manufacturer, distributor, pharmacy } = await loadFixture(deployFixture);
      expect(await registry.hasRole(MANUFACTURER, manufacturer.address)).to.equal(true);
      expect(await registry.hasRole(DISTRIBUTOR, distributor.address)).to.equal(true);
      expect(await registry.hasRole(PHARMACY, pharmacy.address)).to.equal(true);
    });

    it("lets REGULATOR revoke roles", async () => {
      const { registry, regulator, distributor } = await loadFixture(deployFixture);
      await registry.connect(regulator).revokeRole(DISTRIBUTOR, distributor.address);
      expect(await registry.hasRole(DISTRIBUTOR, distributor.address)).to.equal(false);
    });

    it("reverts when a non-regulator grants a role", async () => {
      const { registry, manufacturer, stranger } = await loadFixture(deployFixture);
      await expect(registry.connect(manufacturer).grantRole(PHARMACY, stranger.address))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount")
        .withArgs(manufacturer.address, REGULATOR);
    });

    it("reverts when someone tries to give themselves a role", async () => {
      const { registry, stranger } = await loadFixture(deployFixture);
      await expect(registry.connect(stranger).grantRole(MANUFACTURER, stranger.address))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount")
        .withArgs(stranger.address, REGULATOR);
    });
  });

  // ------------------------------------------------------------------ registerBatch

  describe("registerBatch", () => {
    it("registers a batch and stores every field", async () => {
      const { registry, manufacturer, mfgDate, expDate } = await loadFixture(deployFixture);
      await registry
        .connect(manufacturer)
        .registerBatch("B-001", "Paracetamol 500mg", mfgDate, expDate);

      const batchId = computeBatchId(manufacturer.address, "B-001");
      expect(await registry.batchExists(batchId)).to.equal(true);

      const b = await registry.getBatch(batchId);
      expect(b.batchNumber).to.equal("B-001");
      expect(b.drugName).to.equal("Paracetamol 500mg");
      expect(b.manufactureDate).to.equal(mfgDate);
      expect(b.expiryDate).to.equal(expDate);
      expect(b.manufacturer).to.equal(manufacturer.address);
      expect(b.currentOwner).to.equal(manufacturer.address);
      expect(b.status).to.equal(Status.Active);
    });

    it("returns the batchId computed with the locked formula", async () => {
      const { registry, manufacturer, mfgDate, expDate } = await loadFixture(deployFixture);
      const returned = await registry
        .connect(manufacturer)
        .registerBatch.staticCall("B-001", "Paracetamol 500mg", mfgDate, expDate);
      expect(returned).to.equal(computeBatchId(manufacturer.address, "B-001"));
    });

    it("emits BatchRegistered", async () => {
      const { registry, manufacturer, mfgDate, expDate } = await loadFixture(deployFixture);
      const batchId = computeBatchId(manufacturer.address, "B-001");
      await expect(
        registry.connect(manufacturer).registerBatch("B-001", "Paracetamol 500mg", mfgDate, expDate)
      )
        .to.emit(registry, "BatchRegistered")
        .withArgs(batchId, manufacturer.address, "B-001", "Paracetamol 500mg", expDate);
    });

    it("lets two manufacturers use the same batch number", async () => {
      const { registry, manufacturer, manufacturer2, mfgDate, expDate } =
        await loadFixture(deployFixture);
      await registry.connect(manufacturer).registerBatch("B-001", "Drug A", mfgDate, expDate);
      await registry.connect(manufacturer2).registerBatch("B-001", "Drug B", mfgDate, expDate);

      const id1 = computeBatchId(manufacturer.address, "B-001");
      const id2 = computeBatchId(manufacturer2.address, "B-001");
      expect(id1).to.not.equal(id2);
      expect((await registry.getBatch(id1)).drugName).to.equal("Drug A");
      expect((await registry.getBatch(id2)).drugName).to.equal("Drug B");
    });

    it("reverts with EmptyField for an empty batch number or drug name (WHO traceability)", async () => {
      const { registry, manufacturer, mfgDate, expDate } = await loadFixture(deployFixture);
      await expect(registry.connect(manufacturer).registerBatch("", "Drug", mfgDate, expDate))
        .to.be.revertedWithCustomError(registry, "EmptyField");
      await expect(registry.connect(manufacturer).registerBatch("B-001", "", mfgDate, expDate))
        .to.be.revertedWithCustomError(registry, "EmptyField");
    });

    it("reverts with InvalidDates when the manufacture date is in the future", async () => {
      const { registry, manufacturer, expDate } = await loadFixture(deployFixture);
      const future = BigInt(await time.latest()) + BigInt(10 * DAY);
      await expect(registry.connect(manufacturer).registerBatch("B-001", "Drug", future, expDate))
        .to.be.revertedWithCustomError(registry, "InvalidDates");
    });

    it("reverts with BatchExpired when the batch is already past its expiry date", async () => {
      const { registry, manufacturer } = await loadFixture(deployFixture);
      const now = BigInt(await time.latest());
      await expect(
        registry.connect(manufacturer).registerBatch("B-001", "Drug", now - BigInt(2 * YEAR), now - BigInt(DAY))
      ).to.be.revertedWithCustomError(registry, "BatchExpired");
    });

    it("reverts when the caller is not a manufacturer", async () => {
      const { registry, distributor, stranger, mfgDate, expDate } =
        await loadFixture(deployFixture);
      for (const caller of [distributor, stranger]) {
        await expect(
          registry.connect(caller).registerBatch("B-001", "Drug", mfgDate, expDate)
        ).to.be.revertedWithCustomError(registry, "NotAuthorized");
      }
    });

    it("reverts when the regulator (without MANUFACTURER) registers", async () => {
      const { registry, regulator, mfgDate, expDate } = await loadFixture(deployFixture);
      await expect(
        registry.connect(regulator).registerBatch("B-001", "Drug", mfgDate, expDate)
      ).to.be.revertedWithCustomError(registry, "NotAuthorized");
    });

    it("reverts on a duplicate batch", async () => {
      const { registry, manufacturer, mfgDate, expDate } = await loadFixture(deployFixture);
      await registry.connect(manufacturer).registerBatch("B-001", "Drug", mfgDate, expDate);
      await expect(
        registry.connect(manufacturer).registerBatch("B-001", "Other drug", mfgDate, expDate)
      ).to.be.revertedWithCustomError(registry, "BatchAlreadyExists");
    });

    it("reverts when expiry is before manufacture", async () => {
      const { registry, manufacturer, mfgDate } = await loadFixture(deployFixture);
      await expect(
        registry.connect(manufacturer).registerBatch("B-001", "Drug", mfgDate, mfgDate - 1n)
      ).to.be.revertedWithCustomError(registry, "InvalidDates");
    });

    it("reverts when expiry equals manufacture", async () => {
      const { registry, manufacturer, mfgDate } = await loadFixture(deployFixture);
      await expect(
        registry.connect(manufacturer).registerBatch("B-001", "Drug", mfgDate, mfgDate)
      ).to.be.revertedWithCustomError(registry, "InvalidDates");
    });
  });

  // ------------------------------------------------------------------ verifyBatch

  describe("verifyBatch", () => {
    it("returns NotFound for an unknown batch", async () => {
      const { registry, stranger } = await loadFixture(deployFixture);
      const unknown = computeBatchId(stranger.address, "NOPE");
      expect(await registry.verifyBatch(unknown)).to.equal(VerifyResult.NotFound);
    });

    it("returns Genuine for an active, unexpired batch", async () => {
      const { registry, batchId } = await loadFixture(batchFixture);
      expect(await registry.verifyBatch(batchId)).to.equal(VerifyResult.Genuine);
    });

    it("returns Recalled for a recalled batch", async () => {
      const { registry, module, batchId } = await loadFixture(batchFixture);
      await registry.connect(module).setStatus(batchId, Status.Recalled);
      expect(await registry.verifyBatch(batchId)).to.equal(VerifyResult.Recalled);
    });

    it("returns Expired once the expiry date has passed", async () => {
      const { registry, batchId, expDate } = await loadFixture(batchFixture);
      await time.increaseTo(expDate + 1n);
      expect(await registry.verifyBatch(batchId)).to.equal(VerifyResult.Expired);
    });

    it("still returns Genuine exactly at the expiry second", async () => {
      const { registry, batchId, expDate } = await loadFixture(batchFixture);
      await time.increaseTo(expDate);
      expect(await registry.verifyBatch(batchId)).to.equal(VerifyResult.Genuine);
    });

    it("returns Recalled (not Expired) for a batch that is both", async () => {
      const { registry, module, batchId, expDate } = await loadFixture(batchFixture);
      await registry.connect(module).setStatus(batchId, Status.Recalled);
      await time.increaseTo(expDate + 1n);
      expect(await registry.verifyBatch(batchId)).to.equal(VerifyResult.Recalled);
    });

    it("returns Genuine again after an un-recall", async () => {
      const { registry, module, batchId } = await loadFixture(batchFixture);
      await registry.connect(module).setStatus(batchId, Status.Recalled);
      await registry.connect(module).setStatus(batchId, Status.Active);
      expect(await registry.verifyBatch(batchId)).to.equal(VerifyResult.Genuine);
    });
  });

  // ------------------------------------------------------------------ getBatch / batchExists

  describe("getBatch and batchExists", () => {
    it("batchExists is false for an unknown batch", async () => {
      const { registry, stranger } = await loadFixture(deployFixture);
      expect(await registry.batchExists(computeBatchId(stranger.address, "X"))).to.equal(false);
    });

    it("getBatch reverts with BatchNotFound for an unknown batch", async () => {
      const { registry, stranger } = await loadFixture(deployFixture);
      await expect(
        registry.getBatch(computeBatchId(stranger.address, "X"))
      ).to.be.revertedWithCustomError(registry, "BatchNotFound");
    });
  });

  // ------------------------------------------------------------------ setModule

  describe("setModule", () => {
    it("lets REGULATOR add a module and emits ModuleSet", async () => {
      const { registry, regulator, module } = await loadFixture(deployFixture);
      await expect(registry.connect(regulator).setModule(module.address, true))
        .to.emit(registry, "ModuleSet")
        .withArgs(module.address, true);
      expect(await registry.isModule(module.address)).to.equal(true);
    });

    it("lets REGULATOR remove a module and emits ModuleSet", async () => {
      const { registry, regulator, module } = await loadFixture(batchFixture);
      await expect(registry.connect(regulator).setModule(module.address, false))
        .to.emit(registry, "ModuleSet")
        .withArgs(module.address, false);
      expect(await registry.isModule(module.address)).to.equal(false);
    });

    it("reverts when a non-regulator sets a module", async () => {
      const { registry, manufacturer, stranger } = await loadFixture(deployFixture);
      for (const caller of [manufacturer, stranger]) {
        await expect(
          registry.connect(caller).setModule(caller.address, true)
        ).to.be.revertedWithCustomError(registry, "NotAuthorized");
      }
    });
  });

  // ------------------------------------------------------------------ setOwner

  describe("setOwner", () => {
    it("lets a module change the owner", async () => {
      const { registry, module, distributor, batchId } = await loadFixture(batchFixture);
      await registry.connect(module).setOwner(batchId, distributor.address);
      expect((await registry.getBatch(batchId)).currentOwner).to.equal(distributor.address);
    });

    it("reverts with NotModule for an unregistered address", async () => {
      const { registry, manufacturer, stranger, distributor, batchId } =
        await loadFixture(batchFixture);
      for (const caller of [manufacturer, stranger]) {
        await expect(
          registry.connect(caller).setOwner(batchId, distributor.address)
        ).to.be.revertedWithCustomError(registry, "NotModule");
      }
    });

    it("reverts with NotModule for the regulator too", async () => {
      const { registry, regulator, distributor, batchId } = await loadFixture(batchFixture);
      await expect(
        registry.connect(regulator).setOwner(batchId, distributor.address)
      ).to.be.revertedWithCustomError(registry, "NotModule");
    });

    it("reverts with NotModule after the module is removed", async () => {
      const { registry, regulator, module, distributor, batchId } =
        await loadFixture(batchFixture);
      await registry.connect(regulator).setModule(module.address, false);
      await expect(
        registry.connect(module).setOwner(batchId, distributor.address)
      ).to.be.revertedWithCustomError(registry, "NotModule");
    });

    it("reverts with BatchNotFound for an unknown batch", async () => {
      const { registry, module, distributor, stranger } = await loadFixture(batchFixture);
      await expect(
        registry.connect(module).setOwner(computeBatchId(stranger.address, "X"), distributor.address)
      ).to.be.revertedWithCustomError(registry, "BatchNotFound");
    });
  });

  // ------------------------------------------------------------------ setStatus

  describe("setStatus", () => {
    it("lets a module change the status", async () => {
      const { registry, module, batchId } = await loadFixture(batchFixture);
      await registry.connect(module).setStatus(batchId, Status.Recalled);
      expect((await registry.getBatch(batchId)).status).to.equal(Status.Recalled);
    });

    it("reverts with NotModule for an unregistered address", async () => {
      const { registry, manufacturer, stranger, batchId } = await loadFixture(batchFixture);
      for (const caller of [manufacturer, stranger]) {
        await expect(
          registry.connect(caller).setStatus(batchId, Status.Recalled)
        ).to.be.revertedWithCustomError(registry, "NotModule");
      }
    });

    it("reverts with BatchNotFound for an unknown batch", async () => {
      const { registry, module, stranger } = await loadFixture(batchFixture);
      await expect(
        registry.connect(module).setStatus(computeBatchId(stranger.address, "X"), Status.Recalled)
      ).to.be.revertedWithCustomError(registry, "BatchNotFound");
    });
  });

  // ------------------------------------------------------------------ events overview

  describe("Events", () => {
    it("BatchRegistered has indexed batchId and manufacturer", async () => {
      const { registry, manufacturer, mfgDate, expDate } = await loadFixture(deployFixture);
      await expect(
        registry.connect(manufacturer).registerBatch("B-009", "Drug", mfgDate, expDate)
      )
        .to.emit(registry, "BatchRegistered")
        .withArgs(anyValue, manufacturer.address, "B-009", "Drug", expDate);
      const ev = registry.interface.getEvent("BatchRegistered");
      expect(ev.inputs.filter((i) => i.indexed).map((i) => i.name)).to.deep.equal([
        "batchId",
        "manufacturer",
      ]);
    });

    it("ModuleSet has indexed module", async () => {
      const { registry } = await loadFixture(deployFixture);
      const ev = registry.interface.getEvent("ModuleSet");
      expect(ev.inputs.filter((i) => i.indexed).map((i) => i.name)).to.deep.equal(["module"]);
    });
  });
});
