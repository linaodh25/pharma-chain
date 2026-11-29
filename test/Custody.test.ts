import { expect } from "chai";
import { ethers } from "hardhat";
import { time, loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { MANUFACTURER, DISTRIBUTOR, PHARMACY, computeBatchId } from "./helpers/shared";

const YEAR = 365 * 24 * 60 * 60;
const RECALLED = 1; // Status.Recalled in Shared.sol

// Builds a fresh "world": mock registry + Custody + accounts with roles + one batch
async function deployFixture() {
  const [admin, manufacturer, distributor, distributor2, pharmacy, stranger] =
    await ethers.getSigners();

  const Mock = await ethers.getContractFactory("MockBatchRegistry");
  const registry = await Mock.deploy();

  const CustodyFactory = await ethers.getContractFactory("Custody");
  const custody = await CustodyFactory.deploy(await registry.getAddress());

  // roles (the mock has no access control, so anyone can grant)
  await registry.mockGrantRole(MANUFACTURER, manufacturer.address);
  await registry.mockGrantRole(DISTRIBUTOR, distributor.address);
  await registry.mockGrantRole(DISTRIBUTOR, distributor2.address);
  await registry.mockGrantRole(PHARMACY, pharmacy.address);

  // one batch, owned by the manufacturer, expiring in one year
  const batchId = computeBatchId(manufacturer.address, "B-001");
  const expiry = (await time.latest()) + YEAR;
  await registry.mockCreateBatch(
    batchId,
    manufacturer.address,
    manufacturer.address,
    expiry
  );

  return {
    custody, registry, batchId,
    admin, manufacturer, distributor, distributor2, pharmacy, stranger,
  };
}

// Same world, but the batch already moved to the distributor
async function distributorOwnsFixture() {
  const w = await deployFixture();
  await w.custody.connect(w.manufacturer).initiateTransfer(w.batchId, w.distributor.address);
  await w.custody.connect(w.distributor).acceptTransfer(w.batchId);
  return w;
}

// Same world, but the batch already moved to the pharmacy
async function pharmacyOwnsFixture() {
  const w = await deployFixture();
  await w.custody.connect(w.manufacturer).initiateTransfer(w.batchId, w.pharmacy.address);
  await w.custody.connect(w.pharmacy).acceptTransfer(w.batchId);
  return w;
}

describe("Custody", () => {
  describe("setup", () => {
    it("stores the registry address", async () => {
      const { custody, registry } = await loadFixture(deployFixture);
      expect(await custody.registry()).to.equal(await registry.getAddress());
    });

    it("rejects a zero registry address", async () => {
      const CustodyFactory = await ethers.getContractFactory("Custody");
      await expect(CustodyFactory.deploy(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(CustodyFactory, "InvalidAddress");
    });

    it("has an empty history before any transfer", async () => {
      const { custody, batchId } = await loadFixture(deployFixture);
      expect([...(await custody.getCustodyHistory(batchId))]).to.deep.equal([]);
    });
  });

  describe("successful handover", () => {
  it("moves a batch manufacturer -> distributor -> pharmacy", async () => {
    const { custody, registry, batchId, manufacturer, distributor, pharmacy } =
      await loadFixture(deployFixture);

    // step 1: manufacturer starts, distributor accepts
    await expect(
      custody.connect(manufacturer).initiateTransfer(batchId, distributor.address)
    )
      .to.emit(custody, "TransferInitiated")
      .withArgs(batchId, manufacturer.address, distributor.address);

    // initiating does NOT change the owner yet
    expect((await registry.getBatch(batchId)).currentOwner).to.equal(
      manufacturer.address
    );

    await expect(custody.connect(distributor).acceptTransfer(batchId))
      .to.emit(custody, "TransferAccepted")
      .withArgs(batchId, manufacturer.address, distributor.address);

    expect((await registry.getBatch(batchId)).currentOwner).to.equal(
      distributor.address
    );

    // step 2: distributor starts, pharmacy accepts
    await custody.connect(distributor).initiateTransfer(batchId, pharmacy.address);
    await custody.connect(pharmacy).acceptTransfer(batchId);

    expect((await registry.getBatch(batchId)).currentOwner).to.equal(
      pharmacy.address
    );

    // history: manufacturer first, then distributor, then pharmacy
    const history = [...(await custody.getCustodyHistory(batchId))];
    expect(history).to.deep.equal([
      manufacturer.address,
      distributor.address,
      pharmacy.address,
    ]);
  });

  it("lets the manufacturer send directly to a pharmacy", async () => {
    const { custody, registry, batchId, manufacturer, pharmacy } =
      await loadFixture(deployFixture);

    await custody.connect(manufacturer).initiateTransfer(batchId, pharmacy.address);
    await custody.connect(pharmacy).acceptTransfer(batchId);

    expect((await registry.getBatch(batchId)).currentOwner).to.equal(
      pharmacy.address
    );
  });

  it("cannot accept the same transfer twice", async () => {
    const { custody, batchId, manufacturer, distributor } =
      await loadFixture(deployFixture);

    await custody.connect(manufacturer).initiateTransfer(batchId, distributor.address);
    await custody.connect(distributor).acceptTransfer(batchId);

    await expect(custody.connect(distributor).acceptTransfer(batchId))
      .to.be.revertedWithCustomError(custody, "NoPendingTransfer");
  });
});


  describe("initiateTransfer: failures", () => {
    it("rejects an unknown batch", async () => {
      const { custody, manufacturer, distributor } = await loadFixture(deployFixture);
      await expect(
        custody.connect(manufacturer).initiateTransfer(ethers.id("unknown"), distributor.address)
      ).to.be.revertedWithCustomError(custody, "BatchNotFound");
    });

    it("rejects a zero receiver address", async () => {
      const { custody, batchId, manufacturer } = await loadFixture(deployFixture);
      await expect(
        custody.connect(manufacturer).initiateTransfer(batchId, ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(custody, "InvalidAddress");
    });

    it("rejects sending to yourself", async () => {
      const { custody, batchId, manufacturer } = await loadFixture(deployFixture);
      await expect(
        custody.connect(manufacturer).initiateTransfer(batchId, manufacturer.address)
      ).to.be.revertedWithCustomError(custody, "SelfTransfer");
    });

    it("rejects a caller who is not the current owner", async () => {
      const { custody, batchId, stranger, distributor } = await loadFixture(deployFixture);
      await expect(
        custody.connect(stranger).initiateTransfer(batchId, distributor.address)
      ).to.be.revertedWithCustomError(custody, "NotCurrentOwner");
    });

    it("rejects a receiver without a role", async () => {
      const { custody, batchId, manufacturer, stranger } = await loadFixture(deployFixture);
      await expect(
        custody.connect(manufacturer).initiateTransfer(batchId, stranger.address)
      ).to.be.revertedWithCustomError(custody, "TransferNotAllowed");
    });

        it("rejects distributor -> distributor", async () => {
      const { custody, batchId, distributor, distributor2 } =
        await loadFixture(distributorOwnsFixture);
      await expect(
        custody.connect(distributor).initiateTransfer(batchId, distributor2.address)
      ).to.be.revertedWithCustomError(custody, "TransferNotAllowed");
    });

    it("rejects pharmacy -> distributor (pharmacy is the end of the chain)", async () => {
      const { custody, batchId, pharmacy, distributor } =
        await loadFixture(pharmacyOwnsFixture);
      await expect(
        custody.connect(pharmacy).initiateTransfer(batchId, distributor.address)
      ).to.be.revertedWithCustomError(custody, "TransferNotAllowed");
    });

    it("rejects a recalled batch", async () => {
      const { custody, registry, batchId, manufacturer, distributor } =
        await loadFixture(deployFixture);
      await registry.setStatus(batchId, RECALLED);
      await expect(
        custody.connect(manufacturer).initiateTransfer(batchId, distributor.address)
      ).to.be.revertedWithCustomError(custody, "BatchRecalled");
    });

    it("rejects an expired batch", async () => {
      const { custody, batchId, manufacturer, distributor } =
        await loadFixture(deployFixture);
      await time.increase(YEAR + 24 * 60 * 60); // jump past the expiry date
      await expect(
        custody.connect(manufacturer).initiateTransfer(batchId, distributor.address)
      ).to.be.revertedWithCustomError(custody, "BatchExpired");
    });

    it("rejects a second pending transfer for the same batch", async () => {
      const { custody, batchId, manufacturer, distributor, pharmacy } =
        await loadFixture(deployFixture);
      await custody.connect(manufacturer).initiateTransfer(batchId, distributor.address);
      await expect(
        custody.connect(manufacturer).initiateTransfer(batchId, pharmacy.address)
      ).to.be.revertedWithCustomError(custody, "TransferAlreadyPending");
    });
  });


  describe("acceptTransfer: failures", () => {
    it("rejects when there is no pending transfer", async () => {
      const { custody, batchId, distributor } = await loadFixture(deployFixture);
      await expect(custody.connect(distributor).acceptTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "NoPendingTransfer");
    });

    it("rejects anyone except the chosen receiver", async () => {
      const { custody, batchId, manufacturer, distributor, pharmacy, stranger } =
        await loadFixture(deployFixture);
      await custody.connect(manufacturer).initiateTransfer(batchId, distributor.address);

      await expect(custody.connect(stranger).acceptTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "NotPendingReceiver");
      await expect(custody.connect(pharmacy).acceptTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "NotPendingReceiver");
    });

    it("rejects when the batch is recalled after the transfer was started", async () => {
      const { custody, registry, batchId, manufacturer, distributor } =
        await loadFixture(deployFixture);
      await custody.connect(manufacturer).initiateTransfer(batchId, distributor.address);

      await registry.setStatus(batchId, RECALLED); // recall between the two steps

      await expect(custody.connect(distributor).acceptTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "BatchRecalled");
    });

    it("rejects when the batch expires after the transfer was started", async () => {
      const { custody, batchId, manufacturer, distributor } =
        await loadFixture(deployFixture);
      await custody.connect(manufacturer).initiateTransfer(batchId, distributor.address);

      await time.increase(YEAR + 24 * 60 * 60);

      await expect(custody.connect(distributor).acceptTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "BatchExpired");
    });
  });


  describe("cancelTransfer", () => {
    it("lets the sender cancel, then a new transfer can start", async () => {
      const { custody, registry, batchId, manufacturer, distributor, pharmacy } =
        await loadFixture(deployFixture);
      await custody.connect(manufacturer).initiateTransfer(batchId, distributor.address);

      await expect(custody.connect(manufacturer).cancelTransfer(batchId))
        .to.emit(custody, "TransferCancelled")
        .withArgs(batchId, manufacturer.address);

      // the cancelled transfer can no longer be accepted
      await expect(custody.connect(distributor).acceptTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "NoPendingTransfer");

      // owner did not change
      expect((await registry.getBatch(batchId)).currentOwner).to.equal(
        manufacturer.address
      );

      // a new transfer is possible after cancelling
      await custody.connect(manufacturer).initiateTransfer(batchId, pharmacy.address);
      await custody.connect(pharmacy).acceptTransfer(batchId);
      expect((await registry.getBatch(batchId)).currentOwner).to.equal(
        pharmacy.address
      );
    });

    it("rejects when there is no pending transfer", async () => {
      const { custody, batchId, manufacturer } = await loadFixture(deployFixture);
      await expect(custody.connect(manufacturer).cancelTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "NoPendingTransfer");
    });

    it("rejects anyone except the sender", async () => {
      const { custody, batchId, manufacturer, distributor, stranger } =
        await loadFixture(deployFixture);
      await custody.connect(manufacturer).initiateTransfer(batchId, distributor.address);

      await expect(custody.connect(distributor).cancelTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "NotPendingSender");
      await expect(custody.connect(stranger).cancelTransfer(batchId))
        .to.be.revertedWithCustomError(custody, "NotPendingSender");
    });
  });

});