# PharmaChain frontend

Public landing page and Verify Medicine flow. React + TypeScript + Vite + Tailwind, ethers v6. No backend: the browser reads the contracts directly.

## Run

```bash
cd frontend
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # typecheck + production build in dist/
```

## Demo mode vs. real contracts

Until the contracts are deployed, the site runs on sample data (`src/lib/demo.ts`, fictional organisations). The "Try a sample" buttons cover every result: genuine, already sold, recalled, expired, unknown serial, unknown batch.

It switches to the real chain automatically when `src/config/contracts.json` exists. Generate it with
`npx hardhat run scripts/deploy.ts --network localhost` from the repo root (see the root README); it adds:

- `src/config/contracts.json`: `{ chainId, BatchRegistry: { address, abi }, Custody: {...}, SerialsAndRecall: {...} }` (Frontend Brief, section 2). Addresses are never hard-coded.
- `src/config/organizations.json` (optional): `[{ "name", "address", "role", "city" }]` for the manufacturer dropdown and readable names.
- `VITE_RPC_URL` in `.env.local` (optional): read-only RPC. Defaults to a public Sepolia endpoint, or `http://127.0.0.1:8545` for chain 31337 (`npx hardhat node`).

## Where things are

| File | What |
|---|---|
| `src/lib/batch.ts` | `computeBatchId`, `serialLeaf` (same encoding as `test/helpers/shared.ts`), QR parsing |
| `src/lib/verdict.ts` | Display rules from the brief, section 6 (Recalled first) |
| `src/lib/chain.ts` | Contract reads: `verifyBatch`, `getBatch`, `getCustodyHistory`, `verifySerial`, `SerialSold` |
| `src/lib/wallet.ts` | MetaMask connect, network switch, role lookup with `hasRole` |
| `src/components/` | Page sections and the Connect / Scan dialogs |

Box QR codes open `/verify?b=<batchId>&s=<serial>`; the host must serve `index.html` for that path (SPA fallback).
