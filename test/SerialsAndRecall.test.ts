import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture, time } from "@nomicfoundation/hardhat-network-helpers";
import {
  REGULATOR, MANUFACTURER, DISTRIBUTOR, PHARMACY,
  computeBatchId, serialLeaf, buildSerialsTree,
} from "./helpers/shared";

const SERIALS = ["S-001", "S-002", "S-003", "S-004", "S-005"];
const ACTIVE = 0n;
const RECALLED = 1n;

describe("SerialsAndRecall", () => {
  async function deployFixture() {
    const [regulator, manufacturer, otherManufacturer, distributor, pharmacy, otherPharmacy, stranger] =
      await ethers.getSigners();

    const mock = await ethers.deployContract("MockBatchRegistry");
    const serials = await ethers.deployContract("SerialsAndRecall", [await mock.getAddress()]);

    // roles (set directly in the mock: no access control there)
    await mock.mockGrantRole(REGULATOR, regulator.address);
    await mock.mockGrantRole(MANUFACTURER, manufacturer.address);
    await mock.mockGrantRole(MANUFACTURER, otherManufacturer.address);
    await mock.mockGrantRole(DISTRIBUTOR, distributor.address);
    await mock.mockGrantRole(PHARMACY, pharmacy.address);
    await mock.mockGrantRole(PHARMACY, otherPharmacy.address);

    // batch A: made by `manufacturer`, currently owned by `pharmacy`
    const expiry = (await time.latest()) + 365 * 24 * 3600;
    const batchId = computeBatchId(manufacturer.address, "B-001");
    await mock.mockCreateBatch(batchId, manufacturer.address, pharmacy.address, expiry);

    // batch B: same manufacturer, different number, owned by the distributor
    const batchIdB = computeBatchId(manufacturer.address, "B-002");
    await mock.mockCreateBatch(batchIdB, manufacturer.address, distributor.address, expiry);

    const { root, proofFor } = buildSerialsTree(batchId, SERIALS);

    return {
      mock, serials, regulator, manufacturer, otherManufacturer, distributor,
      pharmacy, otherPharmacy, stranger, batchId, batchIdB, root, proofFor,
    };
  }

  // fixture + root already set (most tests start here)
  async function withRootFixture() {
    const f = await deployFixture();
    await f.serials.connect(f.manufacturer).setSerialsRoot(f.batchId, f.root);
    return f;
  }

  describe("constructor", () => {
    it("stores the registry address", async () => {
      const { serials, mock } = await loadFixture(deployFixture);
      expect(await serials.registry()).to.equal(await mock.getAddress());
    });
  });

  describe("setSerialsRoot", () => {
    it("lets the batch manufacturer set the root and emits SerialsRootSet", async () => {
      const { serials, manufacturer, batchId, root } = await loadFixture(deployFixture);
      await expect(serials.connect(manufacturer).setSerialsRoot(batchId, root))
        .to.emit(serials, "SerialsRootSet").withArgs(batchId, root);
      expect(await serials.serialsRoot(batchId)).to.equal(root);
    });

    it("reverts when the root is set a second time", async () => {
      const { serials, manufacturer, batchId, root } = await loadFixture(withRootFixture);
      await expect(serials.connect(manufacturer).setSerialsRoot(batchId, root))
        .to.be.revertedWithCustomError(serials, "RootAlreadySet");
    });

    it("reverts for a manufacturer who does not own this batch", async () => {
      const { serials, otherManufacturer, batchId, root } = await loadFixture(deployFixture);
      await expect(serials.connect(otherManufacturer).setSerialsRoot(batchId, root))
        .to.be.revertedWithCustomError(serials, "NotAuthorized");
    });

    it("reverts for regulator, pharmacy and strangers", async () => {
      const { serials, regulator, pharmacy, stranger, batchId, root } = await loadFixture(deployFixture);
      for (const s of [regulator, pharmacy, stranger]) {
        await expect(serials.connect(s).setSerialsRoot(batchId, root))
          .to.be.revertedWithCustomError(serials, "NotAuthorized");
      }
    });

    it("reverts for an unknown batch", async () => {
      const { serials, mock, manufacturer, root } = await loadFixture(deployFixture);
      await expect(serials.connect(manufacturer).setSerialsRoot(ethers.id("nope"), root))
        .to.be.revertedWithCustomError(mock, "BatchNotFound");
    });

    it("reverts for a zero root", async () => {
      const { serials, manufacturer, batchId } = await loadFixture(deployFixture);
      await expect(serials.connect(manufacturer).setSerialsRoot(batchId, ethers.ZeroHash))
        .to.be.revertedWithCustomError(serials, "InvalidRoot");
    });
  });

  describe("verifySerial", () => {
    it("accepts a valid serial that is not sold", async () => {
      const { serials, batchId, proofFor } = await loadFixture(withRootFixture);
      for (const s of SERIALS) {
        const [valid, sold] = await serials.verifySerial(batchId, s, proofFor(s));
        expect(valid).to.equal(true);
        expect(sold).to.equal(false);
      }
    });

    it("rejects a serial that is not in the tree", async () => {
      const { serials, batchId, proofFor } = await loadFixture(withRootFixture);
      const [valid] = await serials.verifySerial(batchId, "FAKE-999", proofFor("S-001"));
      expect(valid).to.equal(false);
    });

    it("rejects a real serial with the proof of another serial", async () => {
      const { serials, batchId, proofFor } = await loadFixture(withRootFixture);
      const [valid] = await serials.verifySerial(batchId, "S-001", proofFor("S-002"));
      expect(valid).to.equal(false);
    });

    it("rejects a real serial with an empty proof", async () => {
      const { serials, batchId } = await loadFixture(withRootFixture);
      const [valid] = await serials.verifySerial(batchId, "S-001", []);
      expect(valid).to.equal(false);
    });

    it("rejects a proof that belongs to a different batch", async () => {
      const { serials, batchId, batchIdB } = await loadFixture(withRootFixture);
      // same serial strings, but the tree is built for batch B
      const other = buildSerialsTree(batchIdB, SERIALS);
      const [valid] = await serials.verifySerial(batchId, "S-001", other.proofFor("S-001"));
      expect(valid).to.equal(false);
    });

    it("returns (false, false) when no root was set", async () => {
      const { serials, batchId, proofFor } = await loadFixture(deployFixture);
      const [valid, sold] = await serials.verifySerial(batchId, "S-001", proofFor("S-001"));
      expect(valid).to.equal(false);
      expect(sold).to.equal(false);
    });

    it("reports sold = true after markSold", async () => {
      const { serials, pharmacy, batchId, proofFor } = await loadFixture(withRootFixture);
      await serials.connect(pharmacy).markSold(batchId, "S-002", proofFor("S-002"));
      const [valid, sold] = await serials.verifySerial(batchId, "S-002", proofFor("S-002"));
      expect(valid).to.equal(true);
      expect(sold).to.equal(true);
      // other serials are unaffected
      const [, soldOther] = await serials.verifySerial(batchId, "S-001", proofFor("S-001"));
      expect(soldOther).to.equal(false);
    });
  });

  describe("markSold", () => {
    it("lets the owning pharmacy mark a serial and emits SerialSold", async () => {
      const { serials, pharmacy, batchId, proofFor } = await loadFixture(withRootFixture);
      const leaf = serialLeaf(batchId, "S-003");
      await expect(serials.connect(pharmacy).markSold(batchId, "S-003", proofFor("S-003")))
        .to.emit(serials, "SerialSold").withArgs(batchId, leaf, pharmacy.address);
    });

    it("reverts when the same serial is sold twice (cloned box signal)", async () => {
      const { serials, pharmacy, batchId, proofFor } = await loadFixture(withRootFixture);
      await serials.connect(pharmacy).markSold(batchId, "S-003", proofFor("S-003"));
      await expect(serials.connect(pharmacy).markSold(batchId, "S-003", proofFor("S-003")))
        .to.be.revertedWithCustomError(serials, "SerialAlreadySold");
    });

    it("reverts with an invalid proof", async () => {
      const { serials, pharmacy, batchId, proofFor } = await loadFixture(withRootFixture);
      await expect(serials.connect(pharmacy).markSold(batchId, "S-001", proofFor("S-002")))
        .to.be.revertedWithCustomError(serials, "InvalidProof");
      await expect(serials.connect(pharmacy).markSold(batchId, "FAKE", proofFor("S-001")))
        .to.be.revertedWithCustomError(serials, "InvalidProof");
    });

    it("reverts when no root was set yet", async () => {
      const { serials, pharmacy, batchId, proofFor } = await loadFixture(deployFixture);
      await expect(serials.connect(pharmacy).markSold(batchId, "S-001", proofFor("S-001")))
        .to.be.revertedWithCustomError(serials, "InvalidProof");
    });

    it("reverts for a pharmacy that is not the current owner", async () => {
      const { serials, otherPharmacy, batchId, proofFor } = await loadFixture(withRootFixture);
      await expect(serials.connect(otherPharmacy).markSold(batchId, "S-001", proofFor("S-001")))
        .to.be.revertedWithCustomError(serials, "NotAuthorized");
    });

    it("reverts for an owner who does not have the PHARMACY role", async () => {
      const { serials, mock, manufacturer, distributor, batchIdB } = await loadFixture(deployFixture);
      const treeB = buildSerialsTree(batchIdB, SERIALS);
      await serials.connect(manufacturer).setSerialsRoot(batchIdB, treeB.root);
      // distributor owns batch B but is not a pharmacy
      await expect(serials.connect(distributor).markSold(batchIdB, "S-001", treeB.proofFor("S-001")))
        .to.be.revertedWithCustomError(serials, "NotAuthorized");
    });

    it("reverts for manufacturer, regulator and strangers", async () => {
      const { serials, manufacturer, regulator, stranger, batchId, proofFor } = await loadFixture(withRootFixture);
      for (const s of [manufacturer, regulator, stranger]) {
        await expect(serials.connect(s).markSold(batchId, "S-001", proofFor("S-001")))
          .to.be.revertedWithCustomError(serials, "NotAuthorized");
      }
    });

    it("reverts for an unknown batch", async () => {
      const { serials, mock, pharmacy } = await loadFixture(withRootFixture);
      await expect(serials.connect(pharmacy).markSold(ethers.id("nope"), "S-001", []))
        .to.be.revertedWithCustomError(mock, "BatchNotFound");
    });
  });

  describe("recallBatch", () => {
    it("lets the batch manufacturer recall, sets status and emits the event", async () => {
      const { serials, mock, manufacturer, batchId } = await loadFixture(deployFixture);
      await expect(serials.connect(manufacturer).recallBatch(batchId))
        .to.emit(serials, "BatchRecallStatusChanged").withArgs(batchId, true, manufacturer.address);
      expect((await mock.getBatch(batchId)).status).to.equal(RECALLED);
    });

    it("lets the regulator recall any batch", async () => {
      const { serials, mock, regulator, batchId } = await loadFixture(deployFixture);
      await expect(serials.connect(regulator).recallBatch(batchId))
        .to.emit(serials, "BatchRecallStatusChanged").withArgs(batchId, true, regulator.address);
      expect((await mock.getBatch(batchId)).status).to.equal(RECALLED);
    });

    it("reverts for another manufacturer, distributor, pharmacy and strangers", async () => {
      const { serials, otherManufacturer, distributor, pharmacy, stranger, batchId } =
        await loadFixture(deployFixture);
      for (const s of [otherManufacturer, distributor, pharmacy, stranger]) {
        await expect(serials.connect(s).recallBatch(batchId))
          .to.be.revertedWithCustomError(serials, "NotAuthorized");
      }
    });

    it("reverts for an unknown batch", async () => {
      const { serials, mock, manufacturer } = await loadFixture(deployFixture);
      await expect(serials.connect(manufacturer).recallBatch(ethers.id("nope")))
        .to.be.revertedWithCustomError(mock, "BatchNotFound");
    });
  });

  describe("unrecallBatch", () => {
    async function recalledFixture() {
      const f = await deployFixture();
      await f.serials.connect(f.manufacturer).recallBatch(f.batchId);
      return f;
    }

    it("lets the regulator un-recall, sets status back and emits the event", async () => {
      const { serials, mock, regulator, batchId } = await loadFixture(recalledFixture);
      await expect(serials.connect(regulator).unrecallBatch(batchId))
        .to.emit(serials, "BatchRecallStatusChanged").withArgs(batchId, false, regulator.address);
      expect((await mock.getBatch(batchId)).status).to.equal(ACTIVE);
    });

    it("reverts for the manufacturer (only the regulator can un-recall)", async () => {
      const { serials, manufacturer, batchId } = await loadFixture(recalledFixture);
      await expect(serials.connect(manufacturer).unrecallBatch(batchId))
        .to.be.revertedWithCustomError(serials, "NotAuthorized");
    });

    it("reverts for distributor, pharmacy and strangers", async () => {
      const { serials, distributor, pharmacy, stranger, batchId } = await loadFixture(recalledFixture);
      for (const s of [distributor, pharmacy, stranger]) {
        await expect(serials.connect(s).unrecallBatch(batchId))
          .to.be.revertedWithCustomError(serials, "NotAuthorized");
      }
    });

    it("reverts for an unknown batch", async () => {
      const { serials, mock, regulator } = await loadFixture(recalledFixture);
      await expect(serials.connect(regulator).unrecallBatch(ethers.id("nope")))
        .to.be.revertedWithCustomError(mock, "BatchNotFound");
    });

    it("reverts with NotRecalled when the batch is not recalled", async () => {
      const { serials, regulator, batchId } = await loadFixture(deployFixture);
      await expect(serials.connect(regulator).unrecallBatch(batchId))
        .to.be.revertedWithCustomError(serials, "NotRecalled");
    });
  });

  // ---- WHO GDP: recalled / expired stock is never supplied ----
  describe("WHO rules: no sale of recalled or expired stock", () => {
    it("markSold reverts with BatchRecalled on a recalled batch", async () => {
      const { serials, manufacturer, pharmacy, batchId, proofFor } = await loadFixture(withRootFixture);
      await serials.connect(manufacturer).recallBatch(batchId);
      await expect(serials.connect(pharmacy).markSold(batchId, "S-001", proofFor("S-001")))
        .to.be.revertedWithCustomError(serials, "BatchRecalled");
    });

    it("markSold works again after the regulator lifts the recall", async () => {
      const { serials, manufacturer, regulator, pharmacy, batchId, proofFor } = await loadFixture(withRootFixture);
      await serials.connect(manufacturer).recallBatch(batchId);
      await serials.connect(regulator).unrecallBatch(batchId);
      await expect(serials.connect(pharmacy).markSold(batchId, "S-001", proofFor("S-001")))
        .to.emit(serials, "SerialSold");
    });

    it("markSold reverts with BatchExpired once the batch is past expiry", async () => {
      const { serials, pharmacy, batchId, proofFor } = await loadFixture(withRootFixture);
      await time.increase(366 * 24 * 3600);
      await expect(serials.connect(pharmacy).markSold(batchId, "S-001", proofFor("S-001")))
        .to.be.revertedWithCustomError(serials, "BatchExpired");
    });

    it("authorisation is checked before batch state (a stranger still gets NotAuthorized)", async () => {
      const { serials, manufacturer, stranger, batchId, proofFor } = await loadFixture(withRootFixture);
      await serials.connect(manufacturer).recallBatch(batchId);
      await expect(serials.connect(stranger).markSold(batchId, "S-001", proofFor("S-001")))
        .to.be.revertedWithCustomError(serials, "NotAuthorized");
    });

    it("recallBatch reverts with AlreadyRecalled (no duplicate audit events)", async () => {
      const { serials, manufacturer, regulator, batchId } = await loadFixture(deployFixture);
      await serials.connect(manufacturer).recallBatch(batchId);
      await expect(serials.connect(regulator).recallBatch(batchId))
        .to.be.revertedWithCustomError(serials, "AlreadyRecalled");
    });

    it("rejects a zero registry address in the constructor", async () => {
      const f = await ethers.getContractFactory("SerialsAndRecall");
      await expect(f.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(f, "InvalidAddress");
    });
  });
});