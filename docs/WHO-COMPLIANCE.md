# WHO rules: how every part of PharmaChain follows them

Reference: WHO good distribution practices for pharmaceutical products (TRS 957, Annex 5) and
WHO good storage and distribution practices for medical products (TRS 1025, Annex 7).
The blockchain cannot enforce physical rules (temperature, premises), so it enforces the
**traceability and control rules** below. **Every contract and every screen must follow all of them.**

| # | WHO principle | Rule in PharmaChain | Enforced in | Tested in |
|---|---|---|---|---|
| 1 | Supply only between authorised parties | Roles live only in the registry; only REGULATOR grants them; transfer table manufacturer → distributor/pharmacy, distributor → pharmacy; roles re-checked at acceptance | `BatchRegistry` (roles), `Custody._isTransferAllowed` | `Custody.test.ts`, `Integration.test.ts` |
| 2 | Receipt must be confirmed | Two-step handover: owner initiates, **receiver accepts**; ownership changes only at acceptance; sender may cancel | `Custody` | `Custody.test.ts`, `Integration.test.ts` |
| 3 | Recalled stock is never supplied | A recalled batch cannot be **transferred** (Custody) nor **sold** (SerialsAndRecall.markSold); public verification shows "Recalled" first | `Custody._requireActive`, `SerialsAndRecall.markSold`, `BatchRegistry.verifyBatch` | `SerialsAndRecall.test.ts`, `Integration.test.ts` |
| 4 | Expired stock is never supplied | Expiry is computed (never stored). Expired batches cannot be **registered**, **transferred** or **sold** | `BatchRegistry.registerBatch`, `Custody`, `SerialsAndRecall.markSold` | all three test files |
| 5 | Batches must be identifiable | Empty batch number / drug name rejected; manufacture date cannot be in the future; expiry after manufacture | `BatchRegistry.registerBatch` | `BatchRegistry.test.ts` |
| 6 | Recalls are controlled and documented | Only the batch manufacturer or REGULATOR recalls; only REGULATOR lifts; a recall cannot be repeated and only a recalled batch can be lifted (no misleading duplicate events) | `SerialsAndRecall` | `SerialsAndRecall.test.ts` |
| 7 | Records / traceability | Ordered custody history; every action emits a locked event; the Activity page is rebuilt from them | `Custody.getCustodyHistory`, all events | `Custody.test.ts`, `live-chain.test.ts` |
| 8 | Detect falsified products | One Merkle root per batch; a serial from another batch, an unknown serial or a **second sale** of the same serial is rejected / flagged as a possible clone | `SerialsAndRecall` | `SerialsAndRecall.test.ts`, `Integration.test.ts` |

## Checklist for any new code (contract or screen)

- [ ] Does it check the caller's **role** through the registry (never trust `msg.sender` alone)?
- [ ] Does it refuse **recalled** and **expired** batches wherever stock moves or is sold?
- [ ] Does it write a **locked event** so the action appears in the audit trail?
- [ ] Is the rule mirrored in `frontend/src/lib/demo.ts` and has a readable message in `frontend/src/lib/errors.ts`?
- [ ] Is there a success test **and** a revert test?
