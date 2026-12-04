import { Ban, Check, CircleAlert, Loader2, Lock, RotateCcw, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { demoIdentity, explainError, isDemo, recallBatch, unrecallBatch } from "../lib/actions";
import { formatDate, isBatchId } from "../lib/batch";
import type { Identity } from "../lib/identity";
import { batchPath, Link } from "../lib/router";
import { source } from "../lib/source";
import type { BatchDetails } from "../lib/types";
import { Dialog } from "./Modals";
import { Address, Button } from "./ui";
import { DemoBanner, Field, Summary, TxLink, TxNotice, usePageTitle, walletGate, WorkspaceHeader, type Tx as BaseTx, type WalletApi } from "./workspace";

type Tx = BaseTx | { step: "done"; text: string; hash?: string };
type Action = { kind: "recall" | "unrecall"; d: BatchDetails };

/** The reason is optional and stays off-chain: only kept in this browser (Website spec, section 8). */
const REASONS_KEY = "pc-recall-reasons";
function reasons(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(REASONS_KEY) ?? "{}");
  } catch {
    return {};
  }
}
function saveReason(batchId: string, reason: string) {
  try {
    localStorage.setItem(REASONS_KEY, JSON.stringify({ ...reasons(), [batchId.toLowerCase()]: reason }));
  } catch {
    /* storage unavailable: the reason is simply not kept */
  }
}

const name = (a: string) => source.nameOf(a);
const lastRecall = (d: BatchDetails) => d.recalls.filter((r) => r.recalled).at(-1);

export function RecallsPage({ wallet, onConnect, identity }: { wallet: WalletApi; onConnect: () => void; identity: Identity }) {
  usePageTitle("Recalls");
  const gate = walletGate(wallet, onConnect, ["MANUFACTURER", "REGULATOR"], "Recalling a batch is signed by the manufacturer's or the regulator's wallet.");
  const me = identity.address;
  const regulator = identity.roles.includes("Regulator");

  return (
    <div>
        <WorkspaceHeader
          eyebrow="Recalls"
          title="Recalls"
          intro="Stop a dangerous batch everywhere at once. A recalled batch shows “Recalled” to anyone who scans it, and it cannot be moved or sold."
        />
        <DemoBanner>
          {regulator
            ? "As the regulator you can recall any batch and lift a recall."
            : "You can recall your own batches. Lifting a recall is for the regulator only: switch to the regulator in the account menu to try it."}{" "}
          No real transaction is sent; changes are kept in this browser tab.
        </DemoBanner>
        {gate ?? <Recalls me={me!} regulator={regulator} />}
    </div>
  );
}

function Recalls({ me, regulator }: { me: string; regulator: boolean }) {
  const [batches, setBatches] = useState<BatchDetails[] | "error">();
  const [selected, setSelected] = useState(() => new URLSearchParams(window.location.search).get("b") ?? "");
  const [reason, setReason] = useState("");
  const [action, setAction] = useState<Action>();
  const [typed, setTyped] = useState("");
  const [tx, setTx] = useState<Tx>({ step: "idle" });

  const load = useCallback(() => {
    source
      .listBatches()
      .then((all) => setBatches(all.filter((d) => d.batch)))
      .catch(() => setBatches("error"));
  }, []);
  useEffect(load, [load]);

  const list = Array.isArray(batches) ? batches : [];
  const mine = (d: BatchDetails) => regulator || d.batch!.manufacturer.toLowerCase() === me.toLowerCase();
  const candidates = list.filter((d) => d.status !== "RECALLED" && mine(d));
  const recalled = list.filter((d) => d.status === "RECALLED").sort((a, b) => (lastRecall(b)?.at ?? 0) - (lastRecall(a)?.at ?? 0));
  const target = isBatchId(selected) ? list.find((d) => d.batchId.toLowerCase() === selected.toLowerCase()) : undefined;
  const blocked = target && (target.status === "RECALLED" ? "This batch is already recalled." : !mine(target) ? "Only the manufacturer of this batch or the regulator can recall it." : "");
  const busy = tx.step === "wallet" || tx.step === "pending";

  function open(kind: Action["kind"], d: BatchDetails) {
    setTyped("");
    setTx({ step: "idle" });
    setAction({ kind, d });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (target && !blocked) open("recall", target);
  }

  async function send() {
    if (!action) return;
    const { kind, d } = action;
    setTx({ step: "wallet" });
    try {
      const res = await (kind === "recall" ? recallBatch : unrecallBatch)(d.batchId, (hash) => setTx({ step: "pending", hash }));
      if (kind === "recall" && reason.trim()) saveReason(d.batchId, reason.trim());
      setAction(undefined);
      setReason("");
      setSelected("");
      setTx({ step: "done", text: `${d.batch!.drugName} · ${d.batch!.batchNumber} ${kind === "recall" ? "is now recalled" : "is active again"}.`, hash: res.txHash });
      load();
    } catch (e) {
      setTx({ step: "error", message: explainError(e) });
    }
  }

  const saved = reasons();

  return (
    <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="self-start rounded-3xl border border-line bg-white p-5 sm:p-7">
        <h2 className="text-[19px] font-semibold tracking-tight">Recall a batch</h2>
        <p className="mt-1 text-[14px] text-muted">{regulator ? "As regulator you can recall any batch." : "You can recall the batches you registered."}</p>

        {tx.step === "done" && (
          <p role="status" className="mt-4 flex items-start gap-2 rounded-xl bg-ok-bg px-3.5 py-3 text-[14px] text-ok">
            <Check className="mt-0.5 size-4 shrink-0" />
            <span>
              {tx.text} <TxLink hash={tx.hash} />
            </span>
          </p>
        )}

        {batches === "error" ? (
          <p role="alert" className="mt-5 flex gap-2 rounded-xl bg-bad-bg px-3.5 py-3 text-[14px] text-bad">
            <CircleAlert className="mt-0.5 size-4 shrink-0" /> Could not reach the blockchain. Check your connection and try again.
          </p>
        ) : !batches ? (
          <div className="mt-5 h-40 animate-pulse rounded-2xl bg-mint" aria-label="Loading batches" />
        ) : (
          <form onSubmit={submit} noValidate className="mt-5 space-y-5">
            <Field label="Batch" error={blocked || undefined}>
              <select className="field" value={target && !blocked ? target.batchId : selected} onChange={(e) => setSelected(e.target.value)}>
                <option value="">{candidates.length ? "Choose a batch…" : "No batch to recall"}</option>
                {candidates.map((d) => (
                  <option key={d.batchId} value={d.batchId}>
                    {d.batch!.batchNumber} · {d.batch!.drugName}
                    {regulator ? ` · ${name(d.batch!.manufacturer) ?? ""}` : ""}
                  </option>
                ))}
                {target && blocked && <option value={selected}>{target.batch!.batchNumber} · {target.batch!.drugName}</option>}
              </select>
            </Field>
            <Field label="Reason" hint="Optional, kept off-chain">
              <textarea className="field min-h-24 py-3" rows={3} maxLength={300} placeholder="e.g. Contamination found in the production line" value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            {target && !blocked && <History d={target} />}
            <Button type="submit" size="lg" className="w-full bg-bad! hover:opacity-90" disabled={!target || !!blocked}>
              <Ban className="size-4" /> Review and recall
            </Button>
          </form>
        )}
      </section>

      <section>
        <h2 className="text-[19px] font-semibold tracking-tight">Recalled batches</h2>
        <p className="mt-1 text-[14px] text-muted">Where the recalled stock is, so everyone knows who holds it.</p>
        {!batches ? (
          <div className="mt-5 h-40 animate-pulse rounded-3xl bg-mint/70" />
        ) : recalled.length === 0 ? (
          <p className="mt-5 flex items-center gap-2 rounded-3xl border border-line bg-white p-5 text-[14.5px] text-muted">
            <Check className="size-4 text-ok" /> No batch is recalled right now.
          </p>
        ) : (
          <ul className="mt-5 space-y-4">
            {recalled.map((d) => {
              const r = lastRecall(d);
              const note = saved[d.batchId.toLowerCase()];
              return (
                <li key={d.batchId} className="rounded-3xl border border-line bg-white p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[17px] font-semibold tracking-tight">{d.batch!.drugName}</p>
                      <Link href={batchPath(d.batchId)} className="font-mono text-[13px] text-leaf hover:underline">
                        {d.batch!.batchNumber}
                      </Link>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-bad-bg px-2.5 py-1 text-xs font-semibold tracking-wide text-bad uppercase ring-1 ring-bad/20">
                      <span className="size-1.5 rounded-full bg-bad" /> Recalled
                    </span>
                  </div>
                  <dl className="mt-4 space-y-2 text-[14px]">
                    <Summary k="Recalled by" v={r ? <Address address={r.by} name={name(r.by)} /> : "–"} />
                    <Summary k="Date" v={r?.at ? formatDate(r.at) : "–"} />
                    <Summary k="Current owner" v={<Address address={d.batch!.currentOwner} name={name(d.batch!.currentOwner)} />} />
                  </dl>
                  {note && <p className="mt-3 rounded-xl bg-canvas px-3.5 py-2.5 text-[13.5px] text-ink-soft">Reason: {note}</p>}
                  {d.recalls.length > 1 && <History d={d} className="mt-4" />}
                  {(regulator || isDemo) && (
                    <div className="mt-4 border-t border-line pt-4">
                      <Button variant="secondary" size="sm" onClick={() => open("unrecall", d)}>
                        <RotateCcw className="size-4" /> Lift recall
                      </Button>
                      {isDemo && !regulator && <p className="mt-2 text-[12.5px] text-faint">Regulator only: you act as {demoIdentity.name}, so it will be refused.</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Dialog open={!!action} onClose={() => !busy && setAction(undefined)} title={action?.kind === "unrecall" ? "Lift this recall?" : "Recall this batch?"}>
        {action && (
          <>
            <dl className="mt-5 space-y-2.5 rounded-2xl bg-canvas p-4 text-[14.5px]">
              <Summary k="Medicine" v={action.d.batch!.drugName} />
              <Summary k="Batch number" v={<span className="font-mono">{action.d.batch!.batchNumber}</span>} />
              <Summary k="Current owner" v={name(action.d.batch!.currentOwner) ?? "–"} />
            </dl>
            {action.kind === "recall" ? (
              <>
                <p className="mt-4 flex gap-2 text-[14px] text-ink-soft">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-bad" />
                  Everyone who scans this batch will see “Recalled”, and it can no longer be transferred. Only the regulator can undo this.
                </p>
                <Field label={`Type ${action.d.batch!.batchNumber} to confirm`} className="mt-4">
                  <input className="field font-mono text-[14.5px]" value={typed} onChange={(e) => setTyped(e.target.value)} spellCheck={false} autoComplete="off" disabled={busy} />
                </Field>
              </>
            ) : (
              <p className="mt-4 flex gap-2 text-[14px] text-ink-soft">
                <Lock className="mt-0.5 size-4 shrink-0 text-warn" />
                The batch will show as active again and can move through custody. Only do this after the investigation is closed.
              </p>
            )}

            <TxNotice tx={tx.step === "done" ? { step: "idle" } : tx} />

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={() => setAction(undefined)} disabled={busy}>
                Cancel
              </Button>
              <Button
                onClick={send}
                disabled={busy || (action.kind === "recall" && typed.trim() !== action.d.batch!.batchNumber)}
                className={action.kind === "recall" ? "bg-bad! hover:opacity-90" : ""}
              >
                {busy && <Loader2 className="size-4 animate-spin" />}
                {tx.step === "wallet"
                  ? isDemo
                    ? "Signing…"
                    : "Confirm in MetaMask…"
                  : tx.step === "pending"
                    ? action.kind === "recall"
                      ? "Recalling…"
                      : "Lifting…"
                    : action.kind === "recall"
                      ? isDemo
                        ? "Recall batch (demo)"
                        : "Recall batch"
                      : isDemo
                        ? "Lift recall (demo)"
                        : "Lift recall"}
              </Button>
            </div>
          </>
        )}
      </Dialog>
    </div>
  );
}

/** Recall / lift history of one batch (BatchRecallStatusChanged events). */
function History({ d, className = "" }: { d: BatchDetails; className?: string }) {
  return (
    <div className={`rounded-2xl border border-line p-3.5 ${className}`}>
      <p className="text-[12.5px] font-medium text-faint">Recall history</p>
      {d.recalls.length === 0 ? (
        <p className="mt-1 text-[13.5px] text-muted">Never recalled.</p>
      ) : (
        <ol className="mt-2 space-y-1.5">
          {d.recalls.map((r, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-x-3 text-[13.5px]">
              <span className={r.recalled ? "text-bad" : "text-ok"}>
                {r.recalled ? "Recalled" : "Recall lifted"} <span className="text-muted">by {name(r.by) ?? "regulator"}</span>
              </span>
              <span className="text-muted">{r.at ? formatDate(r.at) : ""}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
