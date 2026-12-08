# PharmaChain

Anti-counterfeit medicine verification on a local Ethereum blockchain.
Toumi Rayane, group 9, Blockchain course BC-2026 mini project.

Three Solidity contracts (BatchRegistry, Custody, SerialsAndRecall) plus a React web app.
No money, no token: hashes and state only. Serial numbers never go on-chain, only one Merkle
root per batch.

## Requirements
- Node.js 18 or newer (tested with Node 22), npm
- Internet on the first run (npm packages and the Solidity 0.8.24 compiler)
- Optional: MetaMask in the browser, only to send transactions from the website.
  Verifying a medicine needs no wallet.

## 1. Contracts and tests
```
npm install
npx hardhat compile
npx hardhat test          # 120 contract tests (BatchRegistry 40, Custody 23, SerialsAndRecall 37, Integration 20)
```

## 2. Run the whole system locally
Use three terminals in the project folder:
```
# terminal 1: local blockchain (chain id 31337)
npx hardhat node

# terminal 2: deploy the 3 contracts, whitelist the modules, grant roles,
# seed batch B-001 with 10 serials, write frontend/src/config/*.json
npx hardhat run scripts/deploy.ts --network localhost

# terminal 3: website
cd frontend && npm install && npm run dev        # http://127.0.0.1:5173
```
Start the node (terminal 1) before opening the site. Without `frontend/src/config/contracts.json`
the site runs on built-in sample data (demo mode).

MetaMask: import the Hardhat test accounts (private keys are printed by `hardhat node`) and use
"Switch network" on the site. Accounts: #0 Regulator, #1 Manufacturer, #2 Distributor,
#3 and #4 Pharmacies.
Serials to try on the Verify page: `PC-B001-0001` ... `PC-B001-0010` (batch B-001).

## 3. Front-end tests
```
cd frontend
npm test                                              # 55 pass, 7 live-chain tests skipped
LIVE_CHAIN=1 npx vitest run tests/live-chain.test.ts  # 7 pass, needs the node + deploy above
```

## Demo script
1 verify a box, 2 users and roles, 3 pharmacy cannot register, 4 manufacturer registers and
publishes serials, 5-6 transfer to distributor and accept, 7 distributor to distributor refused,
8 transfer to pharmacy, 9 dispense a box, 10 same box again = possible clone, 11 regulator
recalls, 12 selling is refused, 13 Activity log.

## Project layout
- `contracts/` the three contracts and shared types
- `test/` Hardhat + Chai tests
- `scripts/deploy.ts` deployment and wiring
- `frontend/` React + TypeScript + Vite + Tailwind + ethers v6
- `docs/WHO-COMPLIANCE.md` the eight WHO-derived rules and where each is enforced

## Optional: Sepolia test network
Copy `.env.example` to `.env`, fill `SEPOLIA_RPC_URL` and `PRIVATE_KEY` (throw-away wallet),
then `npx hardhat run scripts/deploy.ts --network sepolia`. Never commit `.env`.