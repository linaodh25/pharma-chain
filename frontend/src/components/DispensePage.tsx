import { Ban, Check, CircleAlert, Loader2, ScanLine, ShieldAlert, ShoppingBag, X } from "lucide-react";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { markSold, proofFor } from "../lib/actions";
import { formatDate, isBatchId, shortHex, type ScannedCode } from "../lib/batch";
import { sameAddress, type Identity } from "../lib/identity";
import { batchPath, Link, queryBatch } from "../lib/router";
import { source } from "../lib/source";
import type { BatchDetails, VerifyOutcome } from "../lib/types";
import { ScanModal } from "./Modals";
import { Button } from "./ui";
import {
  DemoBanner,
  DoneNotice,
  Empty,
  Field,
  LoadError,
  Skeleton,
  Summary,
  TxDialog,
  usePageTitle,
  useLoad,
  walletGate,
  WorkspaceHeader,
  type WalletApi,
} from "./workspace";

type Check = { ok: boolean | undefined; label: string; detail?: string };
interface Result {
  batch: BatchDetails;
  serial: string;
  outcome: VerifyOutcome;
  /** Merkle proof of the box: from the QR, or the off-chain serial store. */
  proof?: string[] | null;
}

export function DispensePage({ wallet, onConnect, identity }: { wallet: WalletApi; onConnect: () => void; identity: Identity }) {
  usePageTitle("Dispense");
  const gate = walletGate(wallet, onConnect, "PHARMACY", "Marking a box as sold is signed by the pharmacy's wallet.");
  return (
    <div>
      <WorkspaceHeader
        eyebrow="Pharmacy"
        title="Dispense a box"
        intro="Record that a box left the pharmacy. A serial can only be sold once, so a second sale of the same serial reveals a cloned box."
      />
      <DemoBanner>No real transaction is sent. Try B-001-000118 (genuine) or B-001-000412 (already sold) in AMX-2611-04.</DemoBanner>
      {gate ?? <Dispense me={identity.address!} />}
    </div>
  );
}

function Dispense({ me }: { me: string }) {
  const batches = useLoad(() => source.listBatches());
  const [batchId, setBatchId] = useState(queryBatch);
  const [serial, setSerial] = useState("");
  const [scanOpen, setScanOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [sold, setSold] = useState<{ serial: string; batch: string; drug: string; at: number; hash?: string }[]>([]);
  const [done, setDone] = useState<{ text: string; hash?: string }>();

  const list = Array.isArray(batches) ? batches : [];
  const stock = list.filter((d) => sameAddress(d.batch?.currentOwner, me));

  const check = useCallback(
    async (id: string, s: string, scannedProof?: string[]) => {
      setError(undefined);
      setResult(undefined);
      setDone(undefined);
      if (!isBatchId(id)) return setError("Choose the batch of the box (or scan its QR).");
      if (!s.trim()) return setError("Type the serial printed on the box.");
      setChecking(true);
      try {
        const [batch, outcome, root] = await Promise.all([source.details(id), source.verify({ batchId: id, serial: s.trim(), proof: scannedProof }, () => {}), source.serialsRoot(id)]);
        if (!batch.batch) return setError("This batch does not exist. Possible counterfeit.");
        const proof = root ? await proofFor(id, s.trim(), root, scannedProof) : undefined;
        setResult({ batch, serial: s.trim(), outcome, proof });
      } catch {
        setError("Could not reach the blockchain. Check your connection and try again.");
      } finally {
        setChecking(false);
      }
    },
    [],
  );

  function submit(e: FormEvent) {
    e.preventDefault();
    void check(batchId, serial);
  }

  const onScan = useCallback(
    (code: ScannedCode) => {
      setScanOpen(false);
      if (code.batchId) setBatchId(code.batchId);
      if (code.serial) setSerial(code.serial);
      if (code.batchId && code.serial) void check(code.batchId, code.serial, code.proof);
      else setError("This QR has no serial. Scan the QR printed on one box.");
    },
    [check],
  );

  // Pre-checks shown as a checklist before the button is enabled (Website spec A6).
  const checks: Check[] = result
    ? (() => {
        const b = result.batch;
        const sc = result.outcome.serialCheck;
        const held = sameAddress(b.batch!.currentOwner, me);
        return [
          { ok: held, label: "Batch is held by this pharmacy", detail: held ? undefined : `Current holder: ${source.nameOf(b.batch!.currentOwner) ?? shortHex(b.batch!.currentOwner)}` },
          { ok: b.status === "GENUINE", label: "Batch is genuine (not recalled, not expired)", detail: b.status === "GENUINE" ? undefined : `Status: ${b.status.toLowerCase()}` },
          {
            ok: sc?.state === "valid" ? !sc.sold : sc?.state === "no-root" || sc?.state === "invalid" || sc?.state === "no-proof" ? false : undefined,
            label: "Serial is valid and not sold yet",
            detail:
              sc?.state === "no-root"
                ? "The manufacturer has not published the serials of this batch."
                : sc?.state === "no-proof"
                  ? "No proof for this serial here: scan the QR on the box."
                  : sc?.state === "invalid"
                    ? "Not part of this batch."
                    : sc?.state === "valid" && sc.sold
                      ? `Already sold${sc.soldBy ? ` by ${sc.soldBy}` : ""}${sc.soldOn ? ` on ${sc.soldOn}` : ""}.`
                      : undefined,
          },
        ];
      })()
    : [];
  const ready = result && checks.every((c) => c.ok);
  const sc = result?.outcome.serialCheck;

  return (
    <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
      <div className="space-y-6">
        <section className="rounded-3xl border border-line bg-white p-5 sm:p-7">
          <Button variant="lime" size="lg" className="w-full" onClick={() => setScanOpen(true)}>
            <ScanLine className="size-5" /> Scan the box QR
          </Button>
          <div className="my-5 flex items-center gap-3 text-[12px] font-medium tracking-wide text-faint uppercase">
            <span className="h-px flex-1 bg-line" /> or type it <span className="h-px flex-1 bg-line" />
          </div>
          {batches === "error" ? (
            <LoadError />
          ) : !batches ? (
            <Skeleton className="h-32" />
          ) : (
            <form onSubmit={submit} noValidate className="space-y-5">
              <Field label="Batch" hint="Batches in your stock">
                <select className="field" value={stock.some((d) => sameAddress(d.batchId, batchId)) ? stock.find((d) => sameAddress(d.batchId, batchId))!.batchId : batchId ? "__other" : ""} onChange={(e) => setBatchId(e.target.value)}>
                  <option value="">{stock.length ? "Choose a batch…" : "No batch in stock"}</option>
                  {stock.map((d) => (
                    <option key={d.batchId} value={d.batchId}>
                      {d.batch!.batchNumber} · {d.batch!.drugName}
                      {d.status !== "GENUINE" ? ` · ${d.status.toLowerCase()}` : ""}
                    </option>
                  ))}
                  {batchId && !stock.some((d) => sameAddress(d.batchId, batchId)) && <option value="__other">Scanned batch {shortHex(batchId)}</option>}
                </select>
              </Field>
              <Field label="Serial number" hint="Printed on the box">
                <input className="field font-mono text-[14.5px]" placeholder="e.g. B-001-000118" value={serial} onChange={(e) => setSerial(e.target.value)} spellCheck={false} autoComplete="off" />
              </Field>
              <Button type="submit" size="lg" variant="secondary" className="w-full" disabled={checking}>
                {checking ? <Loader2 className="size-4 animate-spin" /> : <ShieldAlert className="size-4" />} Check the box
              </Button>
            </form>
          )}
          {error && (
            <p role="alert" className="mt-4 flex gap-2 rounded-xl bg-bad-bg px-3.5 py-3 text-[14px] text-bad">
              <CircleAlert className="mt-0.5 size-4 shrink-0" /> {error}
            </p>
          )}
        </section>

        {done && <DoneNotice text={done.text} hash={done.hash} onClose={() => setDone(undefined)} />}

        {result && (
          <section className="animate-fade-up rounded-3xl border border-line bg-white p-5 sm:p-7" aria-live="polite">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[17px] font-semibold tracking-tight">{result.batch.batch!.drugName}</p>
                <p className="font-mono text-[13px] text-muted">
                  {result.batch.batch!.batchNumber} · box {result.serial}
                </p>
              </div>
              <Link href={batchPath(result.batch.batchId)} className="text-[13.5px] text-leaf hover:underline">
                Batch page →
              </Link>
            </div>

            {sc?.state === "valid" && sc.sold ? (
              <Alert title="Possible cloned box. Do not sell; report it.">
                This serial was already sold{sc.soldBy ? ` by ${sc.soldBy}` : ""}
                {sc.soldOn ? ` on ${sc.soldOn}` : ""}. A real box can only be sold once.
              </Alert>
            ) : result.batch.status !== "GENUINE" ? (
              <Alert title="Do not dispense.">This batch is {result.batch.status === "RECALLED" ? "recalled" : "expired"}. Keep the box aside and return it.</Alert>
            ) : sc?.state === "invalid" ? (
              <Alert title="Not part of this batch. Possible counterfeit.">The serial does not match the serial numbers published by the manufacturer.</Alert>
            ) : null}

            <ul className="mt-5 space-y-2.5">
              {checks.map((c) => (
                <li key={c.label} className="flex items-start gap-3 text-[14.5px]">
                  <span className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${c.ok ? "bg-ok text-white" : c.ok === false ? "bg-bad text-white" : "bg-mint text-faint"}`}>
                    {c.ok ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                  </span>
                  <span>
                    {c.label}
                    {c.detail && <span className="block text-[13px] text-muted">{c.detail}</span>}
                  </span>
                </li>
              ))}
            </ul>

            <Button size="lg" className="mt-6 w-full" disabled={!ready} onClick={() => setConfirming(true)}>
              <ShoppingBag className="size-4" /> Mark as sold
            </Button>
          </section>
        )}
      </div>

      <aside>
        <h2 className="text-[17px] font-semibold tracking-tight">Sold in this session</h2>
        <p className="mt-1 text-[14px] text-muted">Boxes you marked as sold since you opened this page.</p>
        <div className="mt-4">
          {sold.length === 0 ? (
            <Empty icon={ShoppingBag} title="No box sold yet" />
          ) : (
            <ul className="divide-y divide-line rounded-3xl border border-line bg-white">
              {sold.map((s) => (
                <li key={s.batch + s.serial} className="flex items-center justify-between gap-3 px-5 py-3 text-[14px]">
                  <span className="min-w-0">
                    <span className="block font-mono">{s.serial}</span>
                    <span className="block truncate text-[13px] text-muted">
                      {s.drug} · {s.batch}
                    </span>
                  </span>
                  <span className="shrink-0 text-[13px] text-muted">{formatDate(s.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      <ScanModal open={scanOpen} onClose={() => setScanOpen(false)} onResult={onScan} />

      <TxDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Mark this box as sold?"
        confirmLabel="Mark as sold"
        pendingLabel="Recording…"
        run={(onSent) => markSold(result!.batch.batchId, result!.serial, result!.proof ?? [], onSent)}
        onDone={(hash) => {
          const r = result!;
          setConfirming(false);
          setSold((s) => [{ serial: r.serial, batch: r.batch.batch!.batchNumber, drug: r.batch.batch!.drugName, at: Math.floor(Date.now() / 1000), hash }, ...s]);
          setDone({ text: `Box ${r.serial} marked as sold.`, hash });
          setResult(undefined);
          setSerial("");
        }}
      >
        {result && (
          <dl className="mt-5 space-y-2.5 rounded-2xl bg-canvas p-4 text-[14.5px]">
            <Summary k="Medicine" v={result.batch.batch!.drugName} />
            <Summary k="Batch" v={<span className="font-mono">{result.batch.batch!.batchNumber}</span>} />
            <Summary k="Serial" v={<span className="font-mono">{result.serial}</span>} />
          </dl>
        )}
        <p className="mt-4 text-[14px] text-ink-soft">Anyone who scans this box afterwards will see that it was sold by your pharmacy today.</p>
      </TxDialog>
    </div>
  );
}

function Alert({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="alert" className="mt-5 flex gap-3 rounded-2xl bg-bad p-4 text-white">
      <Ban className="mt-0.5 size-5 shrink-0" />
      <div>
        <p className="text-[16px] font-semibold">{title}</p>
        <p className="mt-0.5 text-[14px] text-white/85">{children}</p>
      </div>
    </div>
  );
}
