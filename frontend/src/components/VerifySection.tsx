import { AlertTriangle, ArrowRight, BadgeCheck, Ban, Box, CircleHelp, Clock, Loader2, ScanLine, SearchX, Terminal } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatDate, normalizeAddress, shortHex, type ScannedCode } from "../lib/batch";
import { SAMPLES } from "../lib/demo";
import { batchPath, Link } from "../lib/router";
import { source } from "../lib/source";
import type { TraceLine, VerifyOutcome, VerifyRequest } from "../lib/types";
import { verdictFor, type Tone } from "../lib/verdict";
import { Pill3D } from "../three/Pill3D";
import { Address, Button, Reveal, SectionHeading, StatusChip, TONE_STYLES } from "./ui";

const OTHER = "__other__";

export function VerifySection({ scanned, onScan }: { scanned?: ScannedCode; onScan: () => void }) {
  const [manufacturer, setManufacturer] = useState(source.manufacturers[0]?.address ?? OTHER);
  const [customAddress, setCustomAddress] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [serial, setSerial] = useState("");
  const [formError, setFormError] = useState<string>();
  const [trace, setTrace] = useState<TraceLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [outcome, setOutcome] = useState<VerifyOutcome>();
  const [runError, setRunError] = useState<string>();
  const runId = useRef(0);

  async function run(req: VerifyRequest) {
    const id = ++runId.current;
    // On phones the result sits below the form: bring it into view.
    const showResult = () => window.innerWidth < 1024 && document.getElementById("verify-result")?.scrollIntoView({ block: "start" });
    requestAnimationFrame(showResult);
    setLoading(true);
    setOutcome(undefined);
    setRunError(undefined);
    setTrace([]);
    try {
      const out = await source.verify(req, (line) => id === runId.current && setTrace((t) => [...t, line]));
      if (id === runId.current) {
        setOutcome(out);
        requestAnimationFrame(showResult);
      }
    } catch {
      if (id === runId.current) setRunError("Could not reach the blockchain. Check your connection and try again.");
    } finally {
      if (id === runId.current) setLoading(false);
    }
  }

  function submit(e?: FormEvent) {
    e?.preventDefault();
    const m = manufacturer === OTHER ? normalizeAddress(customAddress) : manufacturer;
    if (!m) return setFormError("Enter a valid manufacturer address (0x…).");
    if (!batchNumber.trim()) return setFormError("Enter the batch number printed on the box.");
    setFormError(undefined);
    void run({ manufacturer: m, batchNumber, serial });
  }

  // A scanned QR (from the hero or the scan dialog) starts verification right away.
  useEffect(() => {
    if (!scanned) return;
    if (scanned.manufacturer) {
      const known = source.manufacturers.some((o) => o.address.toLowerCase() === scanned.manufacturer!.toLowerCase());
      setManufacturer(known ? scanned.manufacturer : OTHER);
      if (!known) setCustomAddress(scanned.manufacturer);
    }
    setBatchNumber(scanned.batchNumber ?? "");
    setSerial(scanned.serial ?? "");
    if (window.innerWidth >= 1024) document.getElementById("verify")?.scrollIntoView();
    void run({ ...scanned });
  }, [scanned]);

  return (
    <section id="verify" className="relative border-y border-line bg-white py-20 md:py-28">
      <div className="container-page">
        <Reveal>
          <SectionHeading
            eyebrow="01 · Verify medicine"
            title="Is this box genuine?"
            intro="Choose the manufacturer, type the batch number and, if you like, the serial printed on one box. The answer comes straight from the smart contracts, not from our server."
          />
        </Reveal>

        <div className="mt-12 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-8">
          <Reveal>
            <form onSubmit={submit} className="rounded-3xl border border-line bg-canvas p-5 sm:p-7" noValidate>
              <button
                type="button"
                onClick={onScan}
                className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-[#bccbb8] bg-white px-4 py-3.5 text-left transition-colors hover:border-leaf"
              >
                <span className="flex size-10 items-center justify-center rounded-xl bg-ink">
                  <ScanLine className="size-5 text-lime" />
                </span>
                <span className="flex-1">
                  <span className="block text-[15px] font-medium">Scan the QR code on the box</span>
                  <span className="block text-[13px] text-muted">Fastest way, fills everything in for you</span>
                </span>
                <ArrowRight className="size-4 text-faint" />
              </button>

              <div className="my-6 flex items-center gap-3 text-[12px] text-faint uppercase tracking-wider">
                <span className="h-px flex-1 bg-line" /> or type it <span className="h-px flex-1 bg-line" />
              </div>

              <div className="space-y-4">
                <label className="block">
                  <span className="mb-1.5 block text-[14px] font-medium">Manufacturer</span>
                  <select className="field appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2216%22 height=%2216%22 fill=%22none%22 stroke=%22%2356695d%22 stroke-width=%222%22><path d=%22m4 6 4 4 4-4%22/></svg>')] bg-[right_14px_center] bg-no-repeat pr-10" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)}>
                    {source.manufacturers.map((m) => (
                      <option key={m.address} value={m.address}>
                        {m.name}
                      </option>
                    ))}
                    <option value={OTHER}>Other, enter an address…</option>
                  </select>
                </label>
                {manufacturer === OTHER && (
                  <input className="field font-mono text-[14px]" placeholder="0x… manufacturer address" value={customAddress} onChange={(e) => setCustomAddress(e.target.value)} spellCheck={false} />
                )}
                <label className="block">
                  <span className="mb-1.5 block text-[14px] font-medium">Batch number</span>
                  <input className="field" placeholder="e.g. AMX-2611-04" value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} autoComplete="off" spellCheck={false} />
                </label>
                <label className="block">
                  <span className="mb-1.5 flex items-center justify-between text-[14px] font-medium">
                    Serial number <span className="text-[12.5px] font-normal text-faint">Optional</span>
                  </span>
                  <input className="field" placeholder="e.g. B-001-000118" value={serial} onChange={(e) => setSerial(e.target.value)} autoComplete="off" spellCheck={false} />
                </label>
              </div>

              {formError && (
                <p role="alert" className="mt-4 text-[14px] text-bad">
                  {formError}
                </p>
              )}

              <Button type="submit" size="lg" className="mt-6 w-full" disabled={loading}>
                {loading ? <Loader2 className="size-4 animate-spin" /> : null}
                {loading ? "Reading the blockchain…" : "Verify medicine"}
                {!loading && <ArrowRight className="size-4" />}
              </Button>
              <p className="mt-3 flex gap-2 text-[13px] leading-snug text-muted">
                <CircleHelp className="mt-0.5 size-3.5 shrink-0" />
                The batch number alone is not enough: two manufacturers may use the same number.
              </p>

              {source.mode === "demo" && (
                <div className="mt-6 border-t border-line pt-5">
                  <p className="text-[13px] font-medium text-ink-soft">Try a sample</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {SAMPLES.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        onClick={() => {
                          setManufacturer(s.req.manufacturer);
                          setBatchNumber(s.req.batchNumber);
                          setSerial(s.req.serial);
                          setFormError(undefined);
                          void run(s.req);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[13px] transition-colors hover:border-ink/30"
                      >
                        <span className={`size-1.5 rounded-full ${s.tone === "good" ? "bg-ok" : s.tone === "warn" ? "bg-warn" : "bg-bad"}`} />
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </form>
          </Reveal>

          <Reveal delay={100} className="min-w-0">
            <div id="verify-result" className="flex h-full scroll-mt-20 flex-col gap-4" aria-live="polite">
              <ResultPanel loading={loading} outcome={outcome} error={runError} />
              <ChainReadout trace={trace} loading={loading} />
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

const TONE_ICON: Record<Tone, typeof BadgeCheck> = { genuine: BadgeCheck, recalled: Ban, expired: Clock, notfound: SearchX, neutral: Box };

function ResultPanel({ loading, outcome, error }: { loading: boolean; outcome?: VerifyOutcome; error?: string }) {
  if (error)
    return (
      <div className="flex flex-1 items-center gap-3 rounded-3xl border border-line bg-canvas p-7 text-[15px] text-bad">
        <AlertTriangle className="size-5" /> {error}
      </div>
    );

  if (loading || !outcome)
    return (
      <div className="relative flex min-h-[380px] flex-1 flex-col items-center justify-center overflow-hidden rounded-3xl border border-line bg-canvas px-8 pt-4 pb-9 text-center">
        <div className="grid-bg pointer-events-none absolute inset-0 [mask-image:radial-gradient(circle_at_50%_40%,black,transparent_70%)]" />
        <div className="pointer-events-none absolute top-[40%] left-1/2 size-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime/50 blur-[80px]" />
        <Pill3D busy={loading} className="relative size-[230px] sm:size-[280px] lg:size-[320px]" />
        <p className="relative mt-1 flex items-center gap-2 text-[17px] font-medium">
          {loading && <Loader2 className="size-4 animate-spin text-leaf" />}
          {loading ? "Reading the blockchain…" : "Your result will appear here"}
        </p>
        <p className="relative mt-1 max-w-sm text-[14.5px] text-muted">
          {loading
            ? "Checking the batch, then the box, straight from the contracts."
            : "Recalled, unknown and expired batches are always shown first, even if the box serial is valid."}
        </p>
      </div>
    );

  const v = verdictFor(outcome);
  const t = TONE_STYLES[v.tone];
  const Icon = outcome.status === "NOT_FOUND" ? SearchX : outcome.serialCheck?.state === "invalid" ? AlertTriangle : TONE_ICON[v.tone];
  const b = outcome.batch;
  const daysLeft = b ? Math.ceil((b.expiryDate * 1000 - Date.now()) / 86_400_000) : 0;

  return (
    <div className="flex-1 animate-fade-up overflow-hidden rounded-3xl border border-line bg-white">
      <div className={`flex items-start gap-4 p-6 sm:p-7 ${t.bg}`}>
        <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl text-white ${t.dot}`}>
          <Icon className="size-6" />
        </span>
        <div className="min-w-0">
          <StatusChip tone={v.tone}>{v.label}</StatusChip>
          <p className={`mt-2 text-[22px] leading-tight font-semibold tracking-tight ${t.text}`}>{v.title}</p>
          <p className="mt-1.5 text-[15px] text-ink-soft">{v.advice}</p>
        </div>
      </div>

      {b && (
        <div className="grid gap-6 p-6 sm:p-7 md:grid-cols-2">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-[14px] md:col-span-2">
            <Info k="Medicine" v={b.drugName} />
            <Info k="Batch number" v={<span className="font-mono text-[13.5px]">{b.batchNumber}</span>} />
            <Info k="Manufactured" v={formatDate(b.manufactureDate)} />
            <Info
              k="Expires"
              v={
                <>
                  {formatDate(b.expiryDate)}{" "}
                  <span className={daysLeft < 0 ? "text-warn" : "text-faint"}>
                    ({daysLeft < 0 ? `${-daysLeft} days ago` : `${daysLeft} days left`})
                  </span>
                </>
              }
            />
            <Info k="Manufacturer" v={<Address address={b.manufacturer} name={source.nameOf(b.manufacturer)} />} />
            <Info k="Current holder" v={<Address address={b.currentOwner} name={source.nameOf(b.currentOwner)} />} />
          </dl>

          {outcome.serial && <BoxResult outcome={outcome} />}

          {outcome.custody && (
            <div className={outcome.serial ? "" : "md:col-span-2"}>
              <p className="text-[13px] text-faint">Custody history</p>
              <ol className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-2 text-[13.5px]">
                {outcome.custody.map((a, i) => (
                  <li key={a + i} className="flex items-center gap-2">
                    <span className="rounded-full border border-line bg-canvas px-2.5 py-1 font-medium">{source.nameOf(a) ?? shortHex(a)}</span>
                    {i < outcome.custody!.length - 1 && <ArrowRight className="size-3.5 text-faint" />}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-4 border-t border-line px-6 py-3.5 sm:px-7">
        <p className="min-w-0 truncate font-mono text-[12px] text-faint">batchId {outcome.batchId}</p>
        {b && (
          <Link href={batchPath(outcome.batchId)} className="inline-flex shrink-0 items-center gap-1 text-[14px] font-medium text-leaf hover:underline">
            See full history <ArrowRight className="size-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}

function BoxResult({ outcome }: { outcome: VerifyOutcome }) {
  const c = outcome.serialCheck;
  const rows: Record<string, { tone: Tone; text: string; note: string }> = {
    "no-root": { tone: "notfound", text: "Box-level check is not available", note: "The manufacturer has not published serial numbers for this batch." },
    "no-proof": { tone: "notfound", text: "Scan the box QR to check this serial", note: "A typed serial needs the proof printed in the QR code." },
    invalid: { tone: "recalled", text: "Serial not recognised for this batch", note: "Possibly counterfeit." },
    sold: {
      tone: "expired",
      text: `Sold${c?.state === "valid" && c.soldBy ? ` by ${c.soldBy}` : ""}${c?.state === "valid" && c.soldOn ? ` on ${c.soldOn}` : ""}`,
      note: "Normal if you bought it. Suspicious if someone offers it as new.",
    },
    fresh: { tone: "genuine", text: "Authentic box, not sold yet", note: "Normal when checked at the pharmacy before sale." },
  };
  const key = !c ? "no-proof" : c.state === "valid" ? (c.sold ? "sold" : "fresh") : c.state;
  const r = rows[key];
  const t = TONE_STYLES[r.tone];
  return (
    <div>
      <p className="text-[13px] text-faint">
        Box <span className="font-mono">{outcome.serial}</span>
      </p>
      <div className={`mt-2.5 rounded-xl px-3.5 py-3 ring-1 ${t.bg} ${t.ring}`}>
        <p className={`text-[14px] font-semibold ${t.text}`}>{r.text}</p>
        <p className="mt-0.5 text-[13px] text-ink-soft">{r.note}</p>
      </div>
    </div>
  );
}

function Info({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-faint">{k}</dt>
      <dd className="mt-0.5 font-medium [overflow-wrap:anywhere]">{v}</dd>
    </div>
  );
}

const TRACE_COLOR = { neutral: "text-white/80", good: "text-lime", warn: "text-[#f3c766]", bad: "text-[#ff9f8f]" };

function ChainReadout({ trace, loading }: { trace: TraceLine[]; loading: boolean }) {
  return (
    <div className="rounded-3xl bg-ink p-5 font-mono text-[12.5px] leading-relaxed text-white sm:p-6">
      <div className="mb-3 flex items-center justify-between text-white/50">
        <span className="flex items-center gap-2">
          <Terminal className="size-3.5" /> Chain readout
        </span>
        <span>{source.networkLabel}</span>
      </div>
      {trace.length === 0 && !loading && <p className="text-white/40">› waiting for a batch_</p>}
      <ul className="space-y-1.5">
        {trace.map((l, i) => (
          <li key={i} className="animate-fade-up [animation-duration:.35s]">
            <span className="text-white/45">› </span>
            <span className="break-all">{l.call}</span>
            <span className="text-white/45"> → </span>
            <span className={TRACE_COLOR[l.tone]}>{l.value}</span>
          </li>
        ))}
        {loading && <li className="animate-pulse-dot text-white/50">› …</li>}
      </ul>
    </div>
  );
}
