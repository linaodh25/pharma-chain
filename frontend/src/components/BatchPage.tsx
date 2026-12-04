import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Ban,
  Check,
  Clock,
  ExternalLink,
  Factory,
  Hourglass,
  Landmark,
  Link2,
  Loader2,
  RotateCcw,
  SearchX,
  ShieldCheck,
  Store,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { formatDate, isBatchId, shortHex } from "../lib/batch";
import { acceptTransfer, cancelTransfer } from "../lib/actions";
import { Link, recallsPath, serialsPath, useDataVersion, withBatch } from "../lib/router";
import { source } from "../lib/source";
import type { BatchDetails, RoleLabel, VerifyOutcome } from "../lib/types";
import { Summary, TxDialog } from "./workspace";
import { verdictFor, type Tone } from "../lib/verdict";
import { Address, Button, StatusChip, TONE_STYLES } from "./ui";

const ROLE_ICON: Record<RoleLabel, LucideIcon> = { Manufacturer: Factory, Distributor: Truck, Pharmacy: Store, Regulator: Landmark };

const STATUS_BANNER: Record<BatchDetails["status"], { tone: Tone; icon: LucideIcon; label: string; title: string; advice: string }> = {
  GENUINE: { tone: "genuine", icon: BadgeCheck, label: "Genuine", title: "This batch is registered and active", advice: "Safe to use. Check the serial of your box below for full assurance." },
  RECALLED: { tone: "recalled", icon: Ban, label: "Recalled", title: "Do not sell or take this medicine", advice: "This batch has been recalled. Return it to the pharmacy." },
  EXPIRED: { tone: "expired", icon: Clock, label: "Expired", title: "This batch is past its expiry date", advice: "Do not use it." },
  NOT_FOUND: { tone: "recalled", icon: SearchX, label: "Unknown batch", title: "Possibly counterfeit", advice: "No batch with this id exists on the blockchain." },
};

const name = (a: string) => source.nameOf(a) ?? shortHex(a);

type Viewer = { address?: string; roles: RoleLabel[] };

/** `viewer` = connected wallet (or the demo organisation): shows the action buttons its roles allow. */
export function BatchPage({ batchId, viewer }: { batchId: string; viewer?: Viewer }) {
  const version = useDataVersion();
  const [details, setDetails] = useState<BatchDetails>();
  const [error, setError] = useState<string>();
  const valid = isBatchId(batchId);

  useEffect(() => {
    if (!valid) return;
    let live = true;
    setError(undefined);
    source
      .details(batchId)
      .then((d) => live && setDetails(d))
      .catch(() => live && setError("Could not reach the blockchain. Check your connection and try again."));
    return () => {
      live = false;
    };
  }, [batchId, valid, version]);
  useEffect(() => setDetails(undefined), [batchId]);

  useEffect(() => {
    const b = details?.batch;
    document.title = b ? `${b.drugName} · ${b.batchNumber} · PharmaChain` : "Batch details · PharmaChain";
    return () => {
      document.title = "PharmaChain · Verify your medicine";
    };
  }, [details]);

  return (
    <main className="min-h-[80vh] pt-24 pb-20 md:pt-28">
      <div className="container-page">
        <Link href="/#verify" className="inline-flex items-center gap-1.5 rounded-full py-1 text-[14px] text-muted transition-colors hover:text-ink">
          <ArrowLeft className="size-4" /> Verify another medicine
        </Link>

        {!valid ? (
          <Message icon={AlertTriangle} title="This is not a valid batch link" text="A batch id is 0x followed by 64 hexadecimal characters. Scan the QR code on the box again." />
        ) : error ? (
          <Message icon={AlertTriangle} title="Something went wrong" text={error} />
        ) : !details ? (
          <Skeleton />
        ) : !details.batch ? (
          <>
            <StatusBanner status="NOT_FOUND" />
            <p className="mt-4 font-mono text-[12.5px] break-all text-faint">batchId {batchId}</p>
          </>
        ) : (
          <Loaded d={details} viewer={viewer} />
        )}
      </div>
    </main>
  );
}

function Loaded({ d, viewer: v }: { d: BatchDetails; viewer?: Viewer }) {
  const viewer = v?.address;
  const b = d.batch!;
  const daysLeft = Math.ceil((b.expiryDate * 1000 - Date.now()) / 86_400_000);
  const banner = STATUS_BANNER[d.status];

  return (
    <div className="animate-fade-up">
      <header className="mt-6 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={banner.tone}>{banner.label}</StatusChip>
            {viewer?.toLowerCase() === b.manufacturer.toLowerCase() && d.status !== "RECALLED" && (
              <Link href={recallsPath(d.batchId)} className="text-[13.5px] text-leaf hover:underline">
                Recall →
              </Link>
            )}
            <span className="rounded-full border border-line bg-white px-2.5 py-1 font-mono text-[12.5px]">{b.batchNumber}</span>
          </div>
          <h1 className="mt-3 text-[34px] leading-[1.05] font-semibold tracking-[-0.03em] md:text-[46px]">{b.drugName}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[15px] text-muted">
            Made by <Address address={b.manufacturer} name={source.nameOf(b.manufacturer)} className="text-ink" />
          </p>
        </div>
        <CopyLink />
      </header>

      <StatusBanner status={d.status} />

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <aside className="space-y-6 lg:col-start-3 lg:row-start-1">
          <Card title="Information">
            <dl className="divide-y divide-line text-[14.5px]">
              <Row k="Manufactured" v={formatDate(b.manufactureDate)} />
              <Row
                k="Expires"
                v={
                  <span className={daysLeft < 0 ? "text-warn" : ""}>
                    {formatDate(b.expiryDate)}
                    <span className="block text-right text-[13px] font-normal text-faint">{daysLeft < 0 ? `expired ${-daysLeft} days ago` : `${daysLeft} days left`}</span>
                  </span>
                }
              />
              <Row k="Current holder" v={name(b.currentOwner)} />
              <Row
                k="Serial numbers"
                v={
                  <span className="inline-flex flex-wrap items-center justify-end gap-x-2">
                    {d.serialsSet ? <Yes>Published</Yes> : <span className="text-faint">Not published</span>}
                    {viewer?.toLowerCase() === b.manufacturer.toLowerCase() && (
                      <Link href={serialsPath(d.batchId)} className="text-[13.5px] text-leaf hover:underline">
                        {d.serialsSet ? "Labels →" : "Add →"}
                      </Link>
                    )}
                  </span>
                }
              />
              <Row k="Boxes sold" v={d.serialsSet ? d.soldCount : "–"} />
            </dl>
            <p className="mt-4 text-[12.5px] text-faint">Batch id</p>
            <p className="mt-1 font-mono text-[12px] break-all text-muted">{d.batchId}</p>
          </Card>
          {v?.address && <Actions d={d} viewer={v} />}
          <CheckBox batchId={d.batchId} />
        </aside>

        <div className="space-y-6 lg:col-span-2 lg:col-start-1 lg:row-start-1">
          <Card title="Custody" subtitle="Every handover is signed by both sides: the sender starts it, the receiver accepts it.">
            <Timeline d={d} />
          </Card>
          <Card title="Recall history">
            {d.recalls.length === 0 ? (
              <p className="flex items-center gap-2 text-[14.5px] text-muted">
                <ShieldCheck className="size-4 text-ok" /> This batch has never been recalled.
              </p>
            ) : (
              <ol className="space-y-3">
                {d.recalls.map((r, i) => (
                  <li key={i} className="flex items-start gap-3 rounded-2xl border border-line p-3.5">
                    <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${r.recalled ? "bg-bad-bg text-bad" : "bg-ok-bg text-ok"}`}>
                      {r.recalled ? <Ban className="size-4" /> : <RotateCcw className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-medium">{r.recalled ? "Recalled" : "Recall lifted"}</p>
                      <p className="text-[13.5px] text-muted">by {name(r.by)}</p>
                    </div>
                    <When at={r.at} tx={r.tx} explorer={d.explorerTx} />
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Action buttons shown by role (Website spec P3). The contract still checks every permission. */
function Actions({ d, viewer }: { d: BatchDetails; viewer: Viewer }) {
  const [action, setAction] = useState<"accept" | "cancel">();
  const [done, setDone] = useState<string>();
  const b = d.batch!;
  const me = viewer.address;
  const isMaker = same(b.manufacturer, me);
  const isOwner = same(b.currentOwner, me);
  const regulator = viewer.roles.includes("Regulator");
  const genuine = d.status === "GENUINE";
  const links: { href: string; label: string; tone?: "bad" }[] = [];
  if (isMaker && !d.serialsSet) links.push({ href: serialsPath(d.batchId), label: "Upload serials" });
  if (isOwner && !d.pending && genuine && (viewer.roles.includes("Manufacturer") || viewer.roles.includes("Distributor"))) links.push({ href: withBatch("/app/transfers", d.batchId), label: "Transfer" });
  if (isOwner && viewer.roles.includes("Pharmacy") && genuine) links.push({ href: withBatch("/app/dispense", d.batchId), label: "Dispense a box" });
  if ((isMaker || regulator) && d.status !== "RECALLED") links.push({ href: recallsPath(d.batchId), label: "Recall", tone: "bad" });
  if (regulator && d.status === "RECALLED") links.push({ href: recallsPath(), label: "Un-recall" });
  const receiver = same(d.pending?.to, me);
  const sender = same(d.pending?.from, me);
  if (!links.length && !receiver && !sender && !done) return null;

  return (
    <Card title="Your actions">
      {done && <p className="mb-3 flex items-center gap-2 rounded-xl bg-ok-bg px-3 py-2.5 text-[14px] text-ok"><Check className="size-4" /> {done}</p>}
      <div className="flex flex-wrap gap-2">
        {receiver && (
          <Button size="sm" onClick={() => setAction("accept")} disabled={!genuine}>
            <Check className="size-4" /> Accept transfer
          </Button>
        )}
        {sender && (
          <Button size="sm" variant="secondary" onClick={() => setAction("cancel")}>
            <RotateCcw className="size-4" /> Cancel transfer
          </Button>
        )}
        {links.map((l) => (
          <Link
            key={l.label}
            href={l.href}
            className={`inline-flex h-9 items-center rounded-full border px-3.5 text-[14px] font-medium ${l.tone === "bad" ? "border-bad/30 text-bad hover:bg-bad-bg" : "border-line hover:bg-canvas"}`}
          >
            {l.label}
          </Link>
        ))}
      </div>
      {receiver && !genuine && <p className="mt-3 text-[13px] text-bad">This batch is {d.status.toLowerCase()}: do not accept it.</p>}
      <TxDialog
        open={!!action}
        onClose={() => setAction(undefined)}
        title={action === "accept" ? "Accept this batch?" : "Cancel this transfer?"}
        confirmLabel={action === "accept" ? "Accept transfer" : "Cancel transfer"}
        pendingLabel={action === "accept" ? "Accepting…" : "Cancelling…"}
        danger={action === "cancel"}
        run={(onSent) => (action === "accept" ? acceptTransfer : cancelTransfer)(d.batchId, onSent)}
        onDone={() => {
          setDone(action === "accept" ? "You now hold this batch." : "Transfer cancelled.");
          setAction(undefined);
        }}
      >
        <dl className="mt-5 space-y-2.5 rounded-2xl bg-canvas p-4 text-[14.5px]">
          <Summary k="Batch" v={<span className="font-mono">{b.batchNumber}</span>} />
          <Summary k={action === "accept" ? "From" : "To"} v={d.pending ? name(action === "accept" ? d.pending.from : d.pending.to) : "–"} />
        </dl>
      </TxDialog>
    </Card>
  );
}

function Timeline({ d }: { d: BatchDetails }) {
  const current = d.batch!.currentOwner.toLowerCase();
  return (
    <ol className="relative">
      {d.custody.map((s, i) => {
        const Icon = (s.role && ROLE_ICON[s.role]) || Link2;
        const isCurrent = s.holder.toLowerCase() === current && i === d.custody.length - 1;
        const last = i === d.custody.length - 1 && !d.pending;
        return (
          <li key={s.holder + i} className="relative flex gap-4 pb-6 last:pb-0">
            {!last && <span className="absolute top-11 bottom-1 left-[21px] w-px bg-line" />}
            <span className={`relative flex size-11 shrink-0 items-center justify-center rounded-2xl ${isCurrent ? "bg-ink text-lime" : "border border-line bg-canvas text-leaf"}`}>
              <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[15.5px] font-semibold">{name(s.holder)}</p>
                {isCurrent && <span className="rounded-full bg-lime px-2 py-0.5 text-[11.5px] font-semibold">Current holder</span>}
              </div>
              <p className="text-[13.5px] text-muted">
                {s.role ?? "Holder"} · {s.kind === "registered" ? "registered the batch" : "accepted the batch"}
              </p>
              <p className="mt-0.5 font-mono text-[12px] text-faint">{shortHex(s.holder)}</p>
            </div>
            <When at={s.at} tx={s.tx} explorer={d.explorerTx} />
          </li>
        );
      })}
      {d.pending && (
        <li className="relative flex gap-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border-2 border-dashed border-[#c9d6c6] text-faint">
            <Hourglass className="size-5" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="text-[15.5px] font-semibold text-ink-soft">{name(d.pending.to)}</p>
            <p className="text-[13.5px] text-muted">Transfer pending · sent by {name(d.pending.from)}, waiting for acceptance</p>
          </div>
          <When at={d.pending.at} explorer={d.explorerTx} />
        </li>
      )}
    </ol>
  );
}

function CheckBox({ batchId }: { batchId: string }) {
  const [serial, setSerial] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<VerifyOutcome>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!serial.trim()) return;
    setBusy(true);
    setResult(undefined);
    try {
      setResult(await source.verify({ batchId, serial }, () => {}));
    } finally {
      setBusy(false);
    }
  }

  const v = result && verdictFor(result);
  const t = v && TONE_STYLES[v.tone];
  return (
    <Card title="Check a box" subtitle="Type the serial printed on one box of this batch.">
      <form onSubmit={submit} className="flex gap-2">
        <input className="field" placeholder="e.g. B-001-000118" value={serial} onChange={(e) => setSerial(e.target.value)} spellCheck={false} autoComplete="off" aria-label="Serial number" />
        <Button type="submit" className="shrink-0" disabled={busy || !serial.trim()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : "Check"}
        </Button>
      </form>
      {v && t && (
        <div className={`mt-3 animate-fade-up rounded-xl px-3.5 py-3 ring-1 ${t.bg} ${t.ring}`} aria-live="polite">
          <p className={`text-[14px] font-semibold ${t.text}`}>{v.title}</p>
          <p className="mt-0.5 text-[13px] text-ink-soft">{v.advice}</p>
        </div>
      )}
    </Card>
  );
}

function StatusBanner({ status }: { status: BatchDetails["status"] }) {
  const s = STATUS_BANNER[status];
  const t = TONE_STYLES[s.tone];
  return (
    <div className={`mt-6 flex items-start gap-4 rounded-3xl p-5 ring-1 sm:p-6 ${t.bg} ${t.ring}`} role={status === "GENUINE" ? undefined : "alert"}>
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl text-white ${t.dot}`}>
        <s.icon className="size-6" />
      </span>
      <div>
        <p className={`text-[20px] leading-tight font-semibold tracking-tight sm:text-[22px] ${t.text}`}>{s.title}</p>
        <p className="mt-1 text-[15px] text-ink-soft">{s.advice}</p>
      </div>
    </div>
  );
}

function When({ at, tx, explorer }: { at?: number; tx?: string; explorer?: string }) {
  return (
    <div className="shrink-0 pt-0.5 text-right">
      {at && <p className="text-[13.5px] font-medium">{formatDate(at)}</p>}
      {tx && explorer && (
        <a href={explorer + tx} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[12px] text-leaf hover:underline">
          {shortHex(tx)} <ExternalLink className="size-3" />
        </a>
      )}
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-5 sm:p-6">
      <h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>
      {subtitle && <p className="mt-1 text-[14px] text-muted">{subtitle}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right font-medium">{v}</dd>
    </div>
  );
}

function Yes({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 text-ok">
      <Check className="size-4" /> {children}
    </span>
  );
}

function CopyLink() {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      className="self-start md:self-auto"
      onClick={() => {
        void navigator.clipboard?.writeText(window.location.href);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="size-4 text-ok" /> : <Link2 className="size-4" />}
      {copied ? "Link copied" : "Copy link"}
    </Button>
  );
}

function Message({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="mt-10 flex flex-col items-center rounded-3xl border border-line bg-white px-6 py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-warn-bg text-warn">
        <Icon className="size-6" />
      </span>
      <p className="mt-4 text-[19px] font-semibold">{title}</p>
      <p className="mt-1 max-w-md text-[15px] text-muted">{text}</p>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="mt-6 animate-pulse" aria-label="Loading batch">
      <div className="h-6 w-40 rounded-full bg-mint" />
      <div className="mt-4 h-11 w-2/3 max-w-lg rounded-xl bg-mint" />
      <div className="mt-6 h-24 rounded-3xl bg-mint/80" />
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="h-72 rounded-3xl bg-mint/60 lg:col-span-2" />
        <div className="h-72 rounded-3xl bg-mint/60" />
      </div>
    </div>
  );
}
