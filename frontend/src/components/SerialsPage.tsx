import { ArrowLeft, Check, CircleAlert, Download, FileUp, Lock, Printer, QrCode, ShieldCheck, Wand2 } from "lucide-react";
import QRCode from "qrcode";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { demoIdentity, explainError, isDemo, publishSerials, serialListFor } from "../lib/actions";
import { formatDate, isBatchId, shortHex } from "../lib/batch";
import { buildSerialsTree, encodeProof, type SerialTree } from "../lib/merkle";
import { batchPath, Link } from "../lib/router";
import { proofFileFor, type SerialList } from "../lib/serialStore";
import { source } from "../lib/source";
import type { BatchDetails } from "../lib/types";
import { Dialog } from "./Modals";
import { Address, Button } from "./ui";
import { DemoBanner, download, Field, Gate, Summary, TxLink, TxNotice, usePageTitle, walletGate, WorkspaceHeader, type Tx, type WalletApi } from "./workspace";

const MAX_SERIALS = 10_000;
const MAX_LENGTH = 64;
const SITE = (import.meta.env.VITE_SITE_URL as string | undefined)?.replace(/\/$/, "") || window.location.origin;

/** The link printed in each box QR (Website spec: /verify?b=&s=), plus the box's Merkle proof in `p`. */
export function labelUrl(batchId: string, serial: string, proof: string[]) {
  return `${SITE}/verify?b=${batchId}&s=${encodeURIComponent(serial)}&p=${encodeProof(proof)}`;
}

type Loaded = { details: BatchDetails; root?: string };

export function SerialsPage({ batchId, wallet, onConnect }: { batchId: string; wallet: WalletApi; onConnect: () => void }) {
  usePageTitle("Serial numbers");
  const [data, setData] = useState<Loaded | "error">();
  const [published, setPublished] = useState<{ hash?: string }>();
  const valid = isBatchId(batchId);

  useEffect(() => {
    if (!valid) return;
    let live = true;
    setData(undefined);
    Promise.all([source.details(batchId), source.serialsRoot(batchId)])
      .then(([details, root]) => live && setData({ details, root }))
      .catch(() => live && setData("error"));
    return () => {
      live = false;
    };
  }, [batchId, valid]);

  const me = isDemo ? demoIdentity.address : wallet.state.address;
  const batch = data && data !== "error" ? data.details.batch : undefined;

  let body: ReactNode;
  const gate = walletGate(wallet, onConnect, "MANUFACTURER", "Publishing serial numbers is signed by the manufacturer's wallet.");
  if (!valid) body = <Gate icon={CircleAlert} title="This link is not valid" text="A batch id is 0x followed by 64 hexadecimal characters." />;
  else if (gate) body = gate;
  else if (data === "error") body = <Gate icon={CircleAlert} title="Could not read the blockchain" text="Check your connection and try again." action={<Button onClick={() => location.reload()}>Try again</Button>} />;
  else if (!data) body = <Skeleton />;
  else if (!batch) body = <Gate icon={CircleAlert} title="Batch not found" text="No batch with this id is registered." />;
  else if (batch.manufacturer.toLowerCase() !== me?.toLowerCase())
    body = (
      <Gate
        icon={Lock}
        title="Only the manufacturer of this batch can do this"
        text={`The serial numbers of a batch are published by the organisation that registered it${isDemo ? ` (in demo mode you are ${demoIdentity.name})` : ""}.`}
        action={<Address address={batch.manufacturer} name={source.nameOf(batch.manufacturer)} className="text-[14px]" />}
      />
    );
  else if (data.root)
    body = <Published batchId={batchId} details={data.details} root={data.root} justPublished={published} />;
  else
    body = (
      <Editor
        batchId={batchId}
        details={data.details}
        onPublished={(root, hash) => {
          setPublished({ hash });
          setData({ ...data, root });
          window.scrollTo({ top: 0 });
        }}
      />
    );

  return (
    <main className="min-h-[80vh] pt-24 pb-20 md:pt-28">
      <div className="container-page">
        <Link href={valid ? batchPath(batchId) : "/"} className="mb-5 inline-flex items-center gap-1.5 text-[14px] text-muted hover:text-ink">
          <ArrowLeft className="size-4" /> {valid ? "Batch page" : "Home"}
        </Link>
        <WorkspaceHeader
          title="Serial numbers & QR labels"
          intro={
            batch ? (
              <>
                {batch.drugName} · <span className="font-mono">{batch.batchNumber}</span>. Publish the serial number of every box once, then print one QR label per box.
              </>
            ) : (
              "Publish the serial number of every box once, then print one QR label per box."
            )
          }
        />
        <DemoBanner>No real transaction is sent. Labels open this site, so they only verify in this browser tab.</DemoBanner>
        {body}
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------ editor */

type Mode = "generate" | "paste";

/** One serial per line; for a CSV the first column is used and a "serial" header row is skipped. */
function parseList(text: string): string[] {
  const cells = text
    .split(/\r?\n/)
    .map((l) => l.split(/[,;\t]/)[0].trim().replace(/^"(.*)"$/, "$1").trim())
    .filter(Boolean);
  return /^serials?( ?(number|no\.?))?$/i.test(cells[0] ?? "") ? cells.slice(1) : cells;
}

function generate(prefix: string, start: number, count: number, digits: number): string[] {
  return Array.from({ length: count }, (_, i) => prefix + String(start + i).padStart(digits, "0"));
}

function Editor({ batchId, details, onPublished }: { batchId: string; details: BatchDetails; onPublished: (root: string, hash?: string) => void }) {
  const batch = details.batch!;
  const [mode, setMode] = useState<Mode>("generate");
  const [prefix, setPrefix] = useState(`${batch.batchNumber}-`);
  const [start, setStart] = useState("1");
  const [count, setCount] = useState("100");
  const [digits, setDigits] = useState("6");
  const [pasted, setPasted] = useState("");
  const [fileName, setFileName] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [tx, setTx] = useState<Tx>({ step: "idle" });
  const fileRef = useRef<HTMLInputElement>(null);

  const n = Number(count);
  const genError =
    !Number.isInteger(n) || n < 1 ? "Enter how many boxes (at least 1)." : n > MAX_SERIALS ? `At most ${MAX_SERIALS.toLocaleString("en")} boxes per batch.` : !Number.isInteger(Number(start)) || Number(start) < 0 ? "The first number must be 0 or more." : "";
  // Everything the list depends on, in one value: parsing a long paste is deferred while typing.
  const input = useDeferredValue(mode === "generate" ? JSON.stringify(genError ? null : [prefix, Number(start), n, Math.min(Number(digits) || 0, 12)]) : `paste:${pasted}`);

  const { serials, problem } = useMemo(() => {
    const pasting = input.startsWith("paste:");
    const gen = pasting ? null : (JSON.parse(input) as [string, number, number, number] | null);
    const list = pasting ? parseList(input.slice(6)) : gen ? generate(...gen) : [];
    if (!list.length) return { serials: list, problem: pasting && input.slice(6).trim() ? "No serial numbers found." : "" };
    if (list.length > MAX_SERIALS) return { serials: list, problem: `${list.length.toLocaleString("en")} serials: the limit is ${MAX_SERIALS.toLocaleString("en")} per batch.` };
    const long = list.find((s) => s.length > MAX_LENGTH);
    if (long) return { serials: list, problem: `"${shortHex(long, 12, 4)}" is longer than ${MAX_LENGTH} characters.` };
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const s of list) (seen.has(s) ? dupes : seen).add(s);
    if (dupes.size)
      return { serials: list, problem: `${dupes.size} duplicate serial${dupes.size > 1 ? "s" : ""}: ${[...dupes].slice(0, 3).join(", ")}${dupes.size > 3 ? "…" : ""}. Each box needs its own number.` };
    return { serials: list, problem: "" };
  }, [input]);

  const ready = serials.length > 0 && !problem && !(mode === "generate" && genError);
  const tree = useMemo(() => (ready ? buildSerialsTree(batchId, serials) : undefined), [ready, batchId, serials]);
  const busy = tx.step === "wallet" || tx.step === "pending";

  async function onFile(file?: File) {
    if (!file) return;
    if (file.size > 2_000_000) return setFileName(`${file.name} is too large (2 MB max).`);
    setFileName(file.name);
    setPasted(await file.text());
  }

  async function send() {
    if (!tree) return;
    setTx({ step: "wallet" });
    try {
      const res = await publishSerials(batchId, serials, (hash) => setTx({ step: "pending", hash }));
      setConfirming(false);
      setTx({ step: "idle" });
      onPublished(res.root, res.txHash);
    } catch (e) {
      setTx({ step: "error", message: explainError(e) });
    }
  }

  return (
    <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <section className="rounded-3xl border border-line bg-white p-5 sm:p-7">
        <Step n={1} title="Provide the serial numbers" />
        <div className="mt-4 grid grid-cols-2 rounded-full bg-canvas p-1 text-[14px] sm:inline-grid" role="tablist">
          {(
            [
              ["generate", "Generate", Wand2],
              ["paste", "Paste / upload", FileUp],
            ] as const
          ).map(([m, label, Icon]) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`flex items-center justify-center gap-1.5 rounded-full px-3 py-2 font-medium whitespace-nowrap transition-colors sm:px-4 ${mode === m ? "bg-white shadow-sm ring-1 ring-line" : "text-muted hover:text-ink"}`}
            >
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </div>

        {mode === "generate" ? (
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Field label="Prefix" className="col-span-2">
              <input className="field font-mono text-[14px]" value={prefix} onChange={(e) => setPrefix(e.target.value)} maxLength={40} spellCheck={false} />
            </Field>
            <Field label="First number">
              <input className="field font-mono text-[14px]" inputMode="numeric" value={start} onChange={(e) => setStart(e.target.value.replace(/\D/g, ""))} />
            </Field>
            <Field label="Digits">
              <input className="field font-mono text-[14px]" inputMode="numeric" value={digits} onChange={(e) => setDigits(e.target.value.replace(/\D/g, "").slice(0, 2))} />
            </Field>
            <Field label="Number of boxes" error={genError} className="col-span-2">
              <input className="field font-mono text-[14px]" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} />
            </Field>
            <div className="col-span-2 flex items-end">
              <p className="w-full rounded-xl bg-canvas px-3.5 py-3 font-mono text-[13px] break-all text-ink-soft">
                {ready ? `${serials[0]} … ${serials.at(-1)}` : "–"}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-5">
            <Field label="One serial number per line" hint={fileName ?? "CSV or TXT; first column is used"}>
              <textarea
                className="field min-h-[190px] resize-y py-3 font-mono text-[13.5px] leading-relaxed"
                placeholder={"B-001-000001\nB-001-000002\nB-001-000003"}
                value={pasted}
                onChange={(e) => {
                  setPasted(e.target.value);
                  setFileName(undefined);
                }}
                spellCheck={false}
              />
            </Field>
            <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => fileRef.current?.click()}>
              <FileUp className="size-4" /> Upload a file
            </Button>
          </div>
        )}

        <div className="mt-7 border-t border-line pt-6">
          <Step n={2} title="Check the list" />
          <div className="mt-3">
            {problem ? (
              <p role="alert" className="flex gap-2 rounded-xl bg-bad-bg px-3.5 py-3 text-[14px] text-bad">
                <CircleAlert className="mt-0.5 size-4 shrink-0" /> {problem}
              </p>
            ) : ready ? (
              <p className="flex items-center gap-2 rounded-xl bg-ok-bg px-3.5 py-3 text-[14px] text-ok">
                <Check className="size-4 shrink-0" /> {serials.length.toLocaleString("en")} serial numbers, no duplicates.
              </p>
            ) : (
              <p className="rounded-xl bg-canvas px-3.5 py-3 text-[14px] text-muted">The list is checked as you type.</p>
            )}
          </div>
        </div>

        <div className="mt-7 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-[13.5px] text-muted">
            <Lock className="size-3.5 shrink-0" /> Can be done only once for this batch.
          </p>
          <Button
            size="lg"
            disabled={!ready}
            onClick={() => {
              setTx({ step: "idle" });
              setConfirming(true);
            }}
          >
            Review and publish <QrCode className="size-4" />
          </Button>
        </div>
      </section>

      <aside className="space-y-4">
        <div className="rounded-3xl border border-line bg-white p-5 sm:p-6">
          <Step n={3} title="Merkle root" />
          <p className="mt-2 text-[14px] text-muted">One hash that stands for the whole list. Only this goes on the blockchain; the serials stay off-chain.</p>
          <p className={`mt-4 rounded-xl bg-canvas px-3.5 py-3 font-mono text-[12px] break-all ${tree ? "text-ink-soft" : "text-faint"}`}>{tree?.root ?? "computed when the list is valid"}</p>
        </div>
        {tree && (
          <div className="rounded-3xl border border-line bg-white p-5 sm:p-6">
            <p className="eyebrow !text-faint">Label preview</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {serials.slice(0, 2).map((s) => (
                <Label key={s} batchId={batchId} details={details} serial={s} tree={tree} />
              ))}
            </div>
          </div>
        )}
      </aside>

      <Dialog open={confirming} onClose={() => !busy && setConfirming(false)} title="Publish these serial numbers?">
        <dl className="mt-5 space-y-2.5 rounded-2xl bg-canvas p-4 text-[14.5px]">
          <Summary k="Batch" v={<span className="font-mono">{batch.batchNumber}</span>} />
          <Summary k="Boxes" v={serials.length.toLocaleString("en")} />
          <Summary k="From" v={<span className="font-mono">{serials[0]}</span>} />
          <Summary k="To" v={<span className="font-mono">{serials.at(-1)}</span>} />
          <Summary k="Root" v={<span className="font-mono">{tree && shortHex(tree.root, 10, 6)}</span>} />
        </dl>
        <p className="mt-4 flex gap-2 text-[14px] text-ink-soft">
          <Lock className="mt-0.5 size-4 shrink-0 text-warn" />
          This can only be done once for this batch. Boxes missing from this list will never verify.
        </p>
        <TxNotice tx={tx} />
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={send} disabled={busy}>
            {tx.step === "wallet" ? (isDemo ? "Signing…" : "Confirm in MetaMask…") : tx.step === "pending" ? "Publishing…" : isDemo ? "Publish (demo)" : "Confirm in wallet"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

/* --------------------------------------------------------------- published */

function Published({ batchId, details, root, justPublished }: { batchId: string; details: BatchDetails; root: string; justPublished?: { hash?: string } }) {
  const list = useMemo(() => serialListFor(batchId, root), [batchId, root]);
  const tree = useMemo(() => (list ? buildSerialsTree(batchId, list.serials) : undefined), [batchId, list]);
  const [printing, setPrinting] = useState(false);
  const ok = tree && tree.root === root.toLowerCase();

  return (
    <div className="mt-8 space-y-6">
      <section className="rounded-3xl border border-line bg-white p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl ${justPublished ? "bg-ok text-white" : "bg-mint text-leaf"}`}>
            {justPublished ? <Check className="size-6" /> : <ShieldCheck className="size-6" />}
          </span>
          <div className="min-w-0">
            <h2 className="text-[22px] font-semibold tracking-tight">{justPublished ? "Serial numbers published" : "Serial numbers are published"}</h2>
            <p className="mt-1 text-[15px] text-muted">
              {list ? `${list.serials.length.toLocaleString("en")} boxes` : "The list"} can now be checked one by one. This cannot be changed.
            </p>
            {justPublished && (
              <div className="mt-1">
                <TxLink hash={justPublished.hash} />
              </div>
            )}
          </div>
        </div>
        <div className="mt-5 rounded-xl bg-canvas px-3.5 py-3">
          <p className="text-[12.5px] text-faint">serialsRoot(batchId)</p>
          <p className="mt-1 font-mono text-[12px] break-all text-ink-soft">{root}</p>
        </div>
      </section>

      {list && ok ? (
        <section className="rounded-3xl border border-line bg-white p-5 sm:p-7">
          <Step n={4} title="Print the labels" />
          <p className="mt-2 max-w-2xl text-[14.5px] text-muted">
            One label per box. Each QR opens the Verify page for that box and carries its proof, so it can be checked on-chain without any server.
            {list.savedAt > 0 && ` List saved in this browser on ${formatDate(Math.floor(list.savedAt / 1000))}.`}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={() => setPrinting(true)}>
              <Printer className="size-4" /> Print labels (PDF)
            </Button>
            <Button variant="secondary" onClick={() => download(`serials-${details.batch!.batchNumber}.csv`, toCsv(batchId, list, tree), "text/csv")}>
              <Download className="size-4" /> Download CSV
            </Button>
            <Button variant="ghost" onClick={() => download(`${batchId.toLowerCase()}.json`, JSON.stringify(proofFileFor(list)), "application/json")} title="For the off-chain serial store: lets anyone check a serial typed by hand">
              <Download className="size-4" /> Proof file
            </Button>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {list.serials.slice(0, 6).map((s) => (
              <Label key={s} batchId={batchId} details={details} serial={s} tree={tree} />
            ))}
          </div>
          {list.serials.length > 6 && <p className="mt-3 text-[13.5px] text-faint">+ {(list.serials.length - 6).toLocaleString("en")} more on the printed sheet</p>}
          {printing && <PrintSheet batchId={batchId} details={details} list={list} tree={tree} onDone={() => setPrinting(false)} />}
        </section>
      ) : (
        <section className="rounded-3xl border border-line bg-canvas p-5 text-[14.5px] text-ink-soft sm:p-7">
          <p className="font-medium text-ink">The serial list is not in this browser</p>
          <p className="mt-1">Only the root is on the blockchain. Labels can be printed again from the browser that published the list, or from the CSV saved at that time.</p>
        </section>
      )}
    </div>
  );
}

function toCsv(batchId: string, list: SerialList, tree: SerialTree) {
  const rows = list.serials.map((s) => `${s},${labelUrl(batchId, s, tree.proofFor(s)!)}`);
  return ["serial,qr_link", ...rows].join("\n");
}

/* ------------------------------------------------------------------ labels */

function QrSvg({ text, className }: { text: string; className?: string }) {
  const { path, size } = useMemo(() => {
    const qr = QRCode.create(text, { errorCorrectionLevel: "L" }) // L keeps the modules large enough to print at 30 mm;
    const n = qr.modules.size;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.modules.get(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
    return { path: d, size: n + 4 };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} shapeRendering="crispEdges" role="img" aria-label="QR code">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#0b1f15" />
    </svg>
  );
}

function Label({ batchId, details, serial, tree, print }: { batchId: string; details: BatchDetails; serial: string; tree: SerialTree; print?: boolean }) {
  const b = details.batch!;
  return (
    <div className={print ? "label" : "rounded-2xl border border-line p-3 text-center"}>
      <QrSvg text={labelUrl(batchId, serial, tree.proofFor(serial)!)} className={print ? "label-qr" : "mx-auto w-full max-w-[150px]"} />
      <div className={print ? "label-text" : "mt-2"}>
        <p className={print ? "label-name" : "truncate text-[12.5px] font-medium"}>{b.drugName}</p>
        <p className={print ? "label-mono" : "truncate font-mono text-[11.5px] text-muted"}>Lot {b.batchNumber}</p>
        <p className={print ? "label-mono label-serial" : "truncate font-mono text-[11.5px] font-medium"}>{serial}</p>
        {print && <p className="label-hint">Scan to verify</p>}
      </div>
    </div>
  );
}

/** Renders every label into a print-only sheet, opens the print dialog (Save as PDF), then removes it. */
function PrintSheet({ onDone, ...props }: { batchId: string; details: BatchDetails; list: SerialList; tree: SerialTree; onDone: () => void }) {
  const [host] = useState(() => Object.assign(document.createElement("div"), { id: "print-root" }));
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    document.body.appendChild(host);
    const done = () => onDoneRef.current();
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
      host.remove();
    };
  }, [host]);
  return createPortal(
    <div className="label-sheet">
      {props.list.serials.map((s) => (
        <Label key={s} batchId={props.batchId} details={props.details} serial={s} tree={props.tree} print />
      ))}
    </div>,
    host,
  );
}

/* ------------------------------------------------------------------- misc */

function Step({ n, title }: { n: number; title: string }) {
  return (
    <p className="flex items-center gap-2.5 text-[16px] font-semibold">
      <span className="flex size-6 items-center justify-center rounded-full bg-ink font-mono text-[12px] text-white">{n}</span>
      {title}
    </p>
  );
}

function Skeleton() {
  return (
    <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" aria-busy="true">
      <div className="h-[420px] animate-pulse rounded-3xl bg-canvas" />
      <div className="h-[220px] animate-pulse rounded-3xl bg-canvas" />
    </div>
  );
}
