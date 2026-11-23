// Deployment script (Part 2 writes this when the contracts are merged).
// Order:
//   1. Deploy BatchRegistry
//   2. Deploy Custody(registry) and SerialsAndRecall(registry)
//   3. registry.setModule(custody, true) and registry.setModule(serials, true)
//   4. Grant REGULATOR to the demo regulator, then the other roles
async function main() {}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
