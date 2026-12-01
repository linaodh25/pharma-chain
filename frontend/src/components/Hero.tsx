import { ArrowRight, BadgeCheck, Factory, QrCode, ShieldCheck, Store, Truck, WalletMinimal } from "lucide-react";
import { source } from "../lib/source";
import { Button, StatusChip } from "./ui";

export function Hero({ onScan }: { onScan: () => void }) {
  const live = source.mode === "chain";
  return (
    <section id="top" className="relative overflow-hidden pt-28 pb-16 md:pt-36 md:pb-24">
      <div className="grid-bg pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent)]" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-lime/40 blur-[120px]" />

      <div className="container-page relative grid items-center gap-14 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
        <div className="animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white/70 py-1.5 pr-3.5 pl-2.5 text-[13px] text-ink-soft backdrop-blur">
            <span className="relative flex size-2">
              <span className={`absolute inset-0 rounded-full ${live ? "bg-ok" : "bg-warn"} animate-pulse-dot`} />
            </span>
            {live ? source.networkLabel : "Demo mode · contracts deploying to Sepolia"}
          </span>

          <h1 className="mt-6 text-[44px] leading-[1.04] font-semibold tracking-[-0.04em] sm:text-[56px] lg:text-[60px] xl:text-[68px]">
            Secure medicine.
            <br />
            <span className="sm:whitespace-nowrap">
              <span className="relative inline-block">
                <span className="relative z-10">Trusted</span>
                <span className="absolute inset-x-[-4px] bottom-[0.1em] z-0 h-[0.3em] rounded-sm bg-lime" />
              </span>{" "}
              healthcare.
            </span>
          </h1>

          <p className="mt-6 max-w-xl text-[18px] leading-relaxed text-muted text-pretty">
            PharmaChain records every medicine batch on a public blockchain, from the manufacturer to the pharmacy, so anyone can check
            that a box is genuine in seconds.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Button size="lg" onClick={() => document.getElementById("verify")?.scrollIntoView()}>
              Verify a medicine <ArrowRight className="size-4" />
            </Button>
            <Button size="lg" variant="secondary" onClick={onScan}>
              <QrCode className="size-4" /> Scan the box QR
            </Button>
          </div>

          <ul className="mt-9 flex flex-col gap-x-6 gap-y-3 text-[14px] text-ink-soft sm:flex-row sm:flex-wrap">
            {[
              { icon: WalletMinimal, t: "No wallet or account" },
              { icon: ShieldCheck, t: "Recalls always shown first" },
              { icon: BadgeCheck, t: "Answer comes from the chain" },
            ].map(({ icon: I, t }) => (
              <li key={t} className="flex items-center gap-2">
                <I className="size-4 shrink-0 text-leaf" /> {t}
              </li>
            ))}
          </ul>
        </div>

        <HeroCard />
      </div>
    </section>
  );
}

/** A real-looking verification result, the product itself is the hero image. */
function HeroCard() {
  const steps = [
    { icon: Factory, name: "Helix Pharma", role: "Manufacturer", when: "12 Oct" },
    { icon: Truck, name: "Atlas Distribution", role: "Distributor", when: "19 Oct" },
    { icon: Store, name: "Pharmacie Centrale", role: "Pharmacy", when: "2 Nov" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-[460px] animate-fade-up [animation-delay:150ms] lg:ml-auto">
      <div className="absolute -inset-4 -z-10 rounded-[36px] bg-gradient-to-br from-white/80 to-mint/60 blur-sm" />
      <div className="relative z-10 rounded-[28px] border border-line bg-white p-5 shadow-[0_40px_80px_-40px_rgba(11,31,21,.35)] sm:p-6 sm:pb-12">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[12px] text-faint">verify · AMX-2611-04</span>
          <StatusChip tone="genuine">Genuine</StatusChip>
        </div>

        <div className="mt-5 flex items-start gap-4 rounded-2xl bg-ok-bg p-4">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-ok text-white">
            <BadgeCheck className="size-6" />
          </span>
          <div>
            <p className="text-[17px] font-semibold text-ok">Authentic box, not sold yet</p>
            <p className="mt-0.5 text-[14px] text-ink-soft">Amoxicillin 500 mg · serial B-001-000118</p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-[13.5px]">
          {[
            ["Manufactured", "12 Oct 2026"],
            ["Expires", "20 Oct 2028"],
            ["Current holder", "Pharmacie Centrale"],
            ["Serials", "Merkle root set"],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-faint">{k}</dt>
              <dd className="mt-0.5 font-medium">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-6 border-t border-line pt-5">
          <p className="eyebrow !text-faint">Custody</p>
          <ol className="mt-3 space-y-0">
            {steps.map((s, i) => (
              <li key={s.name} className="relative flex items-center gap-3 pb-3 last:pb-0">
                {i < steps.length - 1 && <span className="absolute top-9 left-[17px] h-[calc(100%-28px)] w-px bg-line" />}
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-canvas">
                  <s.icon className="size-4 text-leaf" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-medium">{s.name}</span>
                  <span className="block text-[12.5px] text-faint">{s.role}</span>
                </span>
                <span className="font-mono text-[12px] text-faint">{s.when}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="absolute -bottom-6 -left-3 z-20 hidden items-center gap-2.5 rounded-2xl border border-line bg-white px-3.5 py-2.5 shadow-lg sm:flex lg:-left-8">
        <span className="flex size-8 items-center justify-center rounded-lg bg-ink">
          <QrCode className="size-4 text-lime" />
        </span>
        <span className="text-[12.5px] leading-tight">
          <span className="block font-medium">QR scanned at the pharmacy</span>
          <span className="font-mono text-faint">verifySerial → (true, false)</span>
        </span>
      </div>
    </div>
  );
}
