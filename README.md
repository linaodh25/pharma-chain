# PharmaChain

Pharmaceutical anti-counterfeit verification on blockchain. Medicine batches are
registered on-chain so pharmacies and patients can verify authenticity.

Full agreements, shared files, and the spec of each contract: `docs/pharmachain.pdf`
(read it before writing any code). The WHO rules every part must follow, and where each is
enforced: `docs/WHO-COMPLIANCE.md`.

## Setup
```
npm install
npx hardhat compile
npx hardhat test          # contracts + integration tests
```

## Parts
| Part | Contract | File |
|---|---|---|
| 1 | BatchRegistry | contracts/BatchRegistry.sol |
| 2 | Custody | contracts/Custody.sol |
| 3 | SerialsAndRecall | contracts/SerialsAndRecall.sol |
| 2 (after merge) | Deployment + integration | scripts/deploy.ts, test/Integration.test.ts |

## Run the whole system locally (contracts + website)
```
# terminal 1: local blockchain
npx hardhat node

# terminal 2: deploy the 3 contracts, wire the modules, grant roles, seed one batch,
# and write frontend/src/config/contracts.json + organizations.json
npx hardhat run scripts/deploy.ts --network localhost

# terminal 3: website
cd frontend && npm install && npm run dev      # http://127.0.0.1:5173
```
In MetaMask, import the Hardhat test accounts (private keys are printed by `hardhat node`) and
press "Switch network" on the site (it adds the local chain for you). Accounts by role:
#0 Regulator, #1 Manufacturer, #2 Distributor, #3 and #4 Pharmacies.
Sample serials to try on the Verify page: `PC-B001-0001` … `PC-B001-0010` (batch B-001, manufacturer #1).

Without `frontend/src/config/contracts.json` the website runs on built-in sample data (demo mode).
**Do not commit a localhost `contracts.json`**: commit it only after a Sepolia deployment.

Live check of the website code against the deployed contracts (opt-in, needs the node above):
`cd frontend && LIVE_CHAIN=1 npx vitest run tests/live-chain.test.ts`

## Sepolia
```
cp .env.example .env     # fill SEPOLIA_RPC_URL and PRIVATE_KEY (throw-away wallet, test ETH only)
MANUFACTURERS=0xAAA,0xBBB DISTRIBUTORS=0xCCC PHARMACIES=0xDDD,0xEEE \
  npx hardhat run scripts/deploy.ts --network sepolia
```
The deployer becomes REGULATOR. The three lists are optional (the regulator can also grant roles
on the website's Users & Roles page).

## Rules
- Work on your own branch (`feat/registry`, `feat/custody`, `feat/serials`), open a Pull Request into `main`.
- Only edit your own files. Never edit shared files (`contracts/shared/Shared.sol`,
  `contracts/mocks/MockBatchRegistry.sol`, `test/helpers/shared.ts`, `hardhat.config.ts`,
  `package.json`) or any function signature or event without everyone's approval.
- Follow the WHO rules in `docs/WHO-COMPLIANCE.md` in every contract and every screen.
- Never commit `.env` or a private key.
