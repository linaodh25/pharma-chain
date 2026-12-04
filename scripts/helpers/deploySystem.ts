import type { Signer } from "ethers";
import { ethers } from "hardhat";
import { DISTRIBUTOR, MANUFACTURER, PHARMACY } from "../../test/helpers/shared";

export interface Actors {
  manufacturers?: string[];
  distributors?: string[];
  pharmacies?: string[];
}

/**
 * Deployment order of docs/pharmachain.pdf, section 9.2. Single source of truth for the
 * deploy script, the integration tests and the frontend config.
 *   1. BatchRegistry (the deployer becomes REGULATOR)
 *   2. Custody(registry) and SerialsAndRecall(registry)
 *   3. registry.setModule(custody, true), registry.setModule(serials, true)
 *   4. the regulator grants the other roles
 */
export async function deploySystem(regulator?: Signer, actors: Actors = {}) {
  const signer = regulator ?? (await ethers.getSigners())[0];

  const registry = await ethers.deployContract("BatchRegistry", [], signer);
  await registry.waitForDeployment();
  const registryAddress = await registry.getAddress();

  const custody = await ethers.deployContract("Custody", [registryAddress], signer);
  const serials = await ethers.deployContract("SerialsAndRecall", [registryAddress], signer);
  await Promise.all([custody.waitForDeployment(), serials.waitForDeployment()]);

  // Without this every setOwner / setStatus call reverts with NotModule().
  await (await registry.connect(signer).setModule(await custody.getAddress(), true)).wait();
  await (await registry.connect(signer).setModule(await serials.getAddress(), true)).wait();

  const grant = async (role: string, list: string[] = []) => {
    for (const a of list) await (await registry.connect(signer).grantRole(role, a)).wait();
  };
  await grant(MANUFACTURER, actors.manufacturers);
  await grant(DISTRIBUTOR, actors.distributors);
  await grant(PHARMACY, actors.pharmacies);

  return { registry, custody, serials, regulator: signer };
}
