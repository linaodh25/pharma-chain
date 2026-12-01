import {
  AlertTriangle,
  ArrowRight,
  Check,
  CircleAlert,
  ExternalLink,
  Factory,
  FlaskConical,
  Loader2,
  Lock,
  Plus,
  QrCode,
  Wallet,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { computeBatchId, formatDate, shortHex } from "../lib/batch";
import { demoIdentity, explainError, explorerTx, isDemo, registerBatch } from "../lib/actions";
import { networkName } from "../lib/chain";
import { batchPath, Link } from "../lib/router";
import { source } from "../lib/source";
import type { useWallet } from "../lib/wallet";
import { Dialog } from "./Modals";
import { Address, Button } from "./ui";

type Wallet = ReturnType<typeof useWallet>;
type Tx = { step: "idle" } | { step: "wallet" } | { step: "pending"; hash?: string } | { step: "done"; batchId: string; hash?: string } | { step: "error"; message: string };

const today = () => new Date().toISOString().slice(0, 10);
/** yyyy-mm-dd from a date picker → unix seconds at 00:00 UTC (uint64 in the contract). */
const toUnix = (d: string) => (d ? Math.floor(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 1000) : 0);

export function RegisterBatchPage({ wallet, onConnect }: { wallet: Wallet; onConnect: () => void }) {
  const { state } = wallet;
  const manufacturer = isDemo ? demoIdentity.address : state.address;

  useEffect(() => {
    document.title = "Register a batch · PharmaChain";
    return () => {
      document.title = "PharmaChain · Verify your medicine";
    };
  }, []);

  let gate: ReactNode = null;
  if (!isDemo) {
    if (state.status !== "connected") gate = <Gate icon={Wallet} title="Connect your wallet" text="Registering a batch is signed by the manufacturer's wallet." action={<Button onClick={onConnect}>Connect wallet</Button>} />;
    else if (state.chainId !== wallet.targetChainId)
      gate = <Gate icon={AlertTriangle} title={`Please switch to ${networkName(wallet.targetChainId)}`} text="Your wallet is on another network." action={<Button onClick={wallet.switchNetwork}>Switch network</Button>} />;
    else if (!state.roles?.includes("MANUFACTURER"))
      gate = <Gate icon={Lock} title="This page is for manufacturers" text="Your wallet does not have the Manufacturer role. Ask the regulator to register your organisation." action={<Address address={state.address!} className="text-[14px]" />} />;
  }

  return (
    <main className="min-h-[80vh] pt-24 pb-20 md:pt-28">
      <div className="container-page">
        <p className="eyebrow">Manufacturer workspace</p>
        <h1 className="mt-2 text-[34px] leading-[1.05] font-semibold tracking-[-0.03em] md:text-[44px]">Register a batch</h1>
        <p className="mt-3 max-w-2xl text-[16px] text-muted">
          Put a new batch on the blockchain. Once registered, anyone can verify it, and it can move to distributors and pharmacies.
        </p>

        {isDemo && (
          <div className="mt-6 flex items-start gap-3 rounded-2xl border border-warn/25 bg-warn-bg px-4 py-3 text-[14px] text-ink-soft">
            <FlaskConical className="mt-0.5 size-4 shrink-0 text-warn" />
            <p>
              <span className="font-medium text-warn">Demo mode.</span> You are acting as <span className="font-medium">{demoIdentity.name}</span>. No real transaction is sent; the batch is
              kept in this browser tab so you can open its page and verify it.
            </p>
          </div>
        )}

        {gate ?? <RegisterForm manufacturer={manufacturer!} />}
      </div>
    </main>
  );
}

function RegisterForm({ manufacturer }: { manufacturer: string }) {
  const [drugName, setDrugName] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [mfg, setMfg] = useState(today());
  const [exp, setExp] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [taken, setTaken] = useState<"checking" | "taken" | "free">();
  const [confirming, setConfirming] = useState(false);
  const [tx, setTx] = useState<Tx>({ step: "idle" });

  const number = batchNumber.trim();
  const batchId = useMemo(() => (number ? computeBatchId(manufacturer, number) : ""), [manufacturer, number]);

  // Duplicate check: the same manufacturer cannot register the same batch number twice.
  useEffect(() => {
    if (!batchId) return setTaken(undefined);
    setTaken("checking");
    const t = setTimeout(() => {
      source
        .batchExists(batchId)
        .then((exists) => setTaken(exists ? "taken" : "free"))
        .catch(() => setTaken(undefined));
    }, 350);
    return () => clearTimeout(t);
  }, [batchId]);

  const errors = {
    drugName: !drugName.trim() ? "Enter the medicine name." : drugName.length > 80 ? "Keep it under 80 characters." : "",
    batchNumber: !number ? "Enter the batch number." : number.length > 40 ? "Keep it under 40 characters." : taken === "taken" ? "You already registered this batch number." : "",
    mfg: !mfg ? "Choose the manufacture date." : "",
    exp: !exp ? "Choose the expiry date." : exp <= mfg ? "The expiry date must be after the manufacture date." : exp <= today() ? "The expiry date must be in the future." : "",
  };
  const valid = !Object.values(errors).some(Boolean) && taken !== "checking";

  function submit(e: FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (valid) {
      setTx({ step: "idle" });
      setConfirming(true);
    }
  }

  async function send() {
    setTx({ step: "wallet" });
    try {
      const res = await registerBatch(
        { batchNumber: number, drugName: drugName.trim(), manufactureDate: toUnix(mfg), expiryDate: toUnix(exp) },
        (hash) => setTx({ step: "pending", hash }),
      );
      setConfirming(false);
      setTx({ step: "done", batchId: res.batchId, hash: res.txHash });
      window.scrollTo({ top: 0 });
    } catch (e) {
      setTx({ step: "error", message: explainError(e) });
    }
  }

  function reset() {
    setDrugName("");
    setBatchNumber("");
    setMfg(today());
    setExp("");
    setShowErrors(false);
    setTx({ step: "idle" });
  }

  if (tx.step === "done") return <Success batchId={tx.batchId} hash={tx.hash} drugName={drugName.trim()} batchNumber={number} onAnother={reset} />;

  const busy = tx.step === "wallet" || tx.step === "pending";
  const err = (k: keyof typeof errors) => (showErrors ? errors[k] : "");

  return (
    <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <form onSubmit={submit} noValidate className="rounded-3xl border border-line bg-white p-5 sm:p-7">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Medicine name" hint="As printed on the box" error={err("drugName")} className="sm:col-span-2">
            <input className="field" placeholder="e.g. Paracetamol 500 mg" value={drugName} onChange={(e) => setDrugName(e.target.value)} maxLength={80} />
          </Field>
          <Field
            label="Batch number"
            error={err("batchNumber") || (taken === "taken" ? errors.batchNumber : "")}
            hint={taken === "checking" ? "Checking…" : taken === "free" && number ? "Available" : "Your own lot number"}
            hintTone={taken === "free" && number ? "ok" : undefined}
            className="sm:col-span-2"
          >
            <input className="field font-mono text-[14.5px]" placeholder="e.g. B-2026-014" value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} maxLength={40} spellCheck={false} autoComplete="off" />
          </Field>
          <Field label="Manufacture date" error={err("mfg")}>
            <input type="date" className="field" value={mfg} onChange={(e) => setMfg(e.target.value)} />
          </Field>
          <Field label="Expiry date" error={err("exp")}>
            <input type="date" className="field" value={exp} min={mfg || undefined} onChange={(e) => setExp(e.target.value)} />
          </Field>
        </div>

        <div className="mt-7 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-[13.5px] text-muted">
            <Lock className="size-3.5 shrink-0" /> Public and permanent once registered.
          </p>
          <Button type="submit" size="lg" disabled={showErrors && !valid}>
            Review and register <ArrowRight className="size-4" />
          </Button>
        </div>
      </form>

      <aside className="space-y-4">
        <Preview manufacturer={manufacturer} drugName={drugName.trim()} batchNumber={number} mfg={mfg} exp={exp} batchId={batchId} />
        <div className="rounded-3xl border border-line bg-canvas p-5 text-[14px] text-ink-soft">
          <p className="font-medium text-ink">What happens next</p>
          <ol className="mt-3 space-y-2.5">
            {["Your wallet signs registerBatch. You become the first owner.", "Publish the serial numbers of the boxes (one Merkle root).", "Send the batch to a distributor or a pharmacy."].map((s, i) => (
              <li key={s} className="flex gap-3">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-white font-mono text-[11px] ring-1 ring-line">{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        </div>
      </aside>

      <Dialog open={confirming} onClose={() => !busy && setConfirming(false)} title="Register this batch?">
        <dl className="mt-5 space-y-2.5 rounded-2xl bg-canvas p-4 text-[14.5px]">
          <Summary k="Medicine" v={drugName.trim()} />
          <Summary k="Batch number" v={<span className="font-mono">{number}</span>} />
          <Summary k="Manufactured" v={formatDate(toUnix(mfg))} />
          <Summary k="Expires" v={formatDate(toUnix(exp))} />
        </dl>
        <p className="mt-4 flex gap-2 text-[14px] text-ink-soft">
          <Lock className="mt-0.5 size-4 shrink-0 text-warn" />
          This record is public and permanent. It cannot be edited or deleted afterwards.
        </p>

        {tx.step === "error" && (
          <p role="alert" className="mt-4 flex gap-2 rounded-xl bg-bad-bg px-3.5 py-3 text-[14px] text-bad">
            <CircleAlert className="mt-0.5 size-4 shrink-0" /> {tx.message}
          </p>
        )}
        {tx.step === "pending" && (
          <p className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-mint px-3.5 py-3 text-[14px]">
            <Loader2 className="size-4 animate-spin text-leaf" /> Waiting for the network to confirm…
            {tx.hash && explorerTx && (
              <a href={explorerTx + tx.hash} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[12.5px] text-leaf hover:underline">
                {shortHex(tx.hash)} <ExternalLink className="size-3" />
              </a>
            )}
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={send} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            {tx.step === "wallet" ? (isDemo ? "Signing…" : "Confirm in MetaMask…") : tx.step === "pending" ? "Registering…" : isDemo ? "Register (demo)" : "Confirm in wallet"}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function Preview({ manufacturer, drugName, batchNumber, mfg, exp, batchId }: { manufacturer: string; drugName: string; batchNumber: string; mfg: string; exp: string; batchId: string }) {
  return (
    <div className="rounded-3xl border border-line bg-white p-5 sm:p-6">
      <div className="flex items-center justify-between">
        <p className="eyebrow !text-faint">Preview</p>
        <span className="rounded-full bg-mint px-2.5 py-1 text-[11.5px] font-semibold text-leaf uppercase">Will be genuine</span>
      </div>
      <p className={`mt-4 text-[22px] font-semibold tracking-tight ${drugName ? "" : "text-faint"}`}>{drugName || "Medicine name"}</p>
      <p className="mt-1 font-mono text-[13.5px] text-muted">{batchNumber || "batch number"}</p>
      <dl className="mt-5 grid grid-cols-2 gap-3 text-[13.5px]">
        <div>
          <dt className="text-faint">Manufactured</dt>
          <dd className="font-medium">{mfg ? formatDate(toUnix(mfg)) : "–"}</dd>
        </div>
        <div>
          <dt className="text-faint">Expires</dt>
          <dd className="font-medium">{exp ? formatDate(toUnix(exp)) : "–"}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-faint">Manufacturer</dt>
          <dd>
            <Address address={manufacturer} name={source.nameOf(manufacturer)} />
          </dd>
        </div>
      </dl>
      <div className="mt-5 rounded-xl bg-canvas px-3.5 py-3">
        <p className="flex items-center gap-1.5 text-[12.5px] text-faint">
          <Factory className="size-3.5" /> batchId = keccak256(abi.encode(manufacturer, batchNumber))
        </p>
        <p className="mt-1 font-mono text-[12px] break-all text-ink-soft">{batchId || "fills in as you type the batch number"}</p>
      </div>
    </div>
  );
}

function Success({ batchId, hash, drugName, batchNumber, onAnother }: { batchId: string; hash?: string; drugName: string; batchNumber: string; onAnother: () => void }) {
  return (
    <div className="mt-8 animate-fade-up rounded-3xl border border-line bg-white p-6 text-center sm:p-10">
      <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-ok text-white">
        <Check className="size-7" />
      </span>
      <h2 className="mt-5 text-[26px] font-semibold tracking-tight">Batch registered</h2>
      <p className="mt-2 text-[16px] text-muted">
        {drugName} · <span className="font-mono">{batchNumber}</span> is now on the blockchain. You are its first owner.
      </p>
      <p className="mx-auto mt-4 max-w-xl font-mono text-[12px] break-all text-faint">batchId {batchId}</p>
      {hash && explorerTx && (
        <a href={explorerTx + hash} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-mono text-[12.5px] text-leaf hover:underline">
          transaction {shortHex(hash)} <ExternalLink className="size-3" />
        </a>
      )}

      <div className="mx-auto mt-8 grid max-w-2xl gap-3 sm:grid-cols-3">
        <Link href={batchPath(batchId)} className="flex h-12 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[15px] font-medium text-white hover:bg-ink-soft">
          View batch page <ArrowRight className="size-4" />
        </Link>
        <button disabled title="Next page to build" className="flex h-12 cursor-not-allowed items-center justify-center gap-2 rounded-full border border-line px-5 text-[15px] font-medium whitespace-nowrap text-faint">
          <QrCode className="size-4" /> Serials · soon
        </button>
        <Button variant="secondary" size="lg" onClick={onAnother}>
          <Plus className="size-4" /> Register another
        </Button>
      </div>
    </div>
  );
}

function Field({ label, hint, hintTone, error, className = "", children }: { label: string; hint?: string; hintTone?: "ok"; error?: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 flex items-center justify-between gap-3 text-[14px] font-medium">
        {label}
        {hint && !error && <span className={`text-[12.5px] font-normal ${hintTone === "ok" ? "text-ok" : "text-faint"}`}>{hint}</span>}
      </span>
      {children}
      {error && (
        <span role="alert" className="mt-1.5 flex items-center gap-1.5 text-[13px] text-bad">
          <CircleAlert className="size-3.5" /> {error}
        </span>
      )}
    </label>
  );
}

function Summary({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right font-medium">{v}</dd>
    </div>
  );
}

function Gate({ icon: Icon, title, text, action }: { icon: typeof Wallet; title: string; text: string; action: ReactNode }) {
  return (
    <div className="mt-8 flex flex-col items-center rounded-3xl border border-line bg-white px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-mint text-leaf">
        <Icon className="size-6" />
      </span>
      <p className="mt-4 text-[19px] font-semibold">{title}</p>
      <p className="mt-1 max-w-md text-[15px] text-muted">{text}</p>
      <div className="mt-5">{action}</div>
    </div>
  );
}
