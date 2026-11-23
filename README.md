# PharmaChain

Pharmaceutical anti-counterfeit verification on blockchain. Medicine batches are
registered on-chain so pharmacies and patients can verify authenticity.

Full agreements, shared files, and the spec of each contract: `docs/pharmachain.pdf`
(read it before writing any code).

## Setup
```
npm install
npx hardhat compile
npx hardhat test
```

## Parts
| Part | Contract | File |
|---|---|---|
| 1 | BatchRegistry | contracts/BatchRegistry.sol |
| 2 | Custody | contracts/Custody.sol |
| 3 | SerialsAndRecall | contracts/SerialsAndRecall.sol |

## Rules
- Work on your own branch (`feat/registry`, `feat/custody`, `feat/serials`), open a Pull Request into `main`.
- Only edit your own files. Never edit shared files (`contracts/shared/Shared.sol`,
  `contracts/mocks/MockBatchRegistry.sol`, `test/helpers/shared.ts`, `hardhat.config.ts`,
  `package.json`) or any function signature or event without everyone's approval.
- Never commit `.env` or a private key.
