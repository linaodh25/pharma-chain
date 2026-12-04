// Deploys the three contracts in the order of docs/pharmachain.pdf section 9.2 and writes the
// files the frontend reads (frontend/src/config/contracts.json, organizations.json).
//
//   Local demo:   npx hardhat node                                   (terminal 1)
//                 npx hardhat run scripts/deploy.ts --network localhost   (terminal 2)
//                 -> also registers one sample batch so the site is not empty (SEED=0 to skip)
//   Sepolia:      set SEPOLIA_RPC_URL and PRIVATE_KEY in .env, then
//                 MANUFACTURERS=0x..,0x.. DISTRIBUTORS=0x.. PHARMACIES=0x.. \
//                 npx hardhat run scripts/deploy.ts --network sepolia
//                 (the deployer becomes REGULATOR; the lists are optional comma-separated addresses)
import { artifacts, ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";
import { buildSerialsTree } from "../test/helpers/shared";
import { deploySystem } from "./helpers/deploySystem";

const FRONTEND = path.join(__dirname, "..", "frontend");
const list = (v?: string) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []);

async function main() {
  const isLocal = network.name === "localhost" || network.name === "hardhat";
  const signers = await ethers.getSigners();
  const [regulator] = signers;

  // Local: Hardhat's built-in accounts play the four organisations.
  // Real network: only the deployer exists; other roles come from env lists.
  const actors = isLocal
    ? { manufacturers: [signers[1].address], distributors: [signers[2].address], pharmacies: [signers[3].address, signers[4].address] }
    : { manufacturers: list(process.env.MANUFACTURERS), distributors: list(process.env.DISTRIBUTORS), pharmacies: list(process.env.PHARMACIES) };

  const { registry, custody, serials } = await deploySystem(regulator, actors);
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  const deployBlock = (await registry.deploymentTransaction()!.wait())!.blockNumber;

  const abi = async (name: string) => (await artifacts.readArtifact(name)).abi;
  const contracts = {
    chainId,
    deployBlock,
    BatchRegistry: { address: await registry.getAddress(), abi: await abi("BatchRegistry") },
    Custody: { address: await custody.getAddress(), abi: await abi("Custody") },
    SerialsAndRecall: { address: await serials.getAddress(), abi: await abi("SerialsAndRecall") },
  };

  const cfgDir = path.join(FRONTEND, "src", "config");
  fs.mkdirSync(cfgDir, { recursive: true });
  fs.writeFileSync(path.join(cfgDir, "contracts.json"), JSON.stringify(contracts, null, 2));

  if (isLocal) {
    const orgs = [
      { name: "Demo Regulator", address: regulator.address, role: "Regulator", city: "Algiers" },
      { name: "Demo Pharma Lab", address: signers[1].address, role: "Manufacturer", city: "Algiers" },
      { name: "Demo Distribution", address: signers[2].address, role: "Distributor", city: "Oran" },
      { name: "Demo Pharmacy 1", address: signers[3].address, role: "Pharmacy", city: "Constantine" },
      { name: "Demo Pharmacy 2", address: signers[4].address, role: "Pharmacy", city: "Annaba" },
    ];
    fs.writeFileSync(path.join(cfgDir, "organizations.json"), JSON.stringify(orgs, null, 2));

    if (process.env.SEED !== "0") {
      const m = signers[1];
      const now = (await ethers.provider.getBlock("latest"))!.timestamp;
      const tx = await registry.connect(m).registerBatch("B-001", "Paracetamol 500mg", now - 86400, now + 2 * 365 * 86400);
      const batchId = (await tx.wait())!.logs
        .map((l) => { try { return registry.interface.parseLog(l as any); } catch { return null; } })
        .find((e) => e?.name === "BatchRegistered")!.args.batchId as string;
      const serialList = Array.from({ length: 10 }, (_, i) => `PC-B001-${String(i + 1).padStart(4, "0")}`);
      const { root, tree } = buildSerialsTree(batchId, serialList);
      await (await serials.connect(m).setSerialsRoot(batchId, root)).wait();
      // Public proof file (hashes only) so a serial typed by hand can be checked by anyone.
      const dir = path.join(FRONTEND, "public", "serials");
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${batchId.toLowerCase()}.json`), JSON.stringify({ batchId, root, leaves: tree.getHexLeaves() }, null, 2));
      console.log(`Seeded batch B-001 (${batchId}) with ${serialList.length} serials: ${serialList[0]} … ${serialList.at(-1)}`);
    }
  }

  console.log(`Network:          ${network.name} (chainId ${chainId})`);
  console.log(`BatchRegistry:    ${contracts.BatchRegistry.address}`);
  console.log(`Custody:          ${contracts.Custody.address}`);
  console.log(`SerialsAndRecall: ${contracts.SerialsAndRecall.address}`);
  console.log(`Regulator:        ${regulator.address}`);
  console.log(`Frontend config written to frontend/src/config/. Start it with: cd frontend && npm run dev`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
