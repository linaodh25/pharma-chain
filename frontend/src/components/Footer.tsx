import { ArrowRight, ExternalLink, QrCode, Wallet } from "lucide-react";
import { shortHex } from "../lib/batch";
import { deployed, networkName, SEPOLIA_CHAIN_ID } from "../lib/chain";
import { Button, Logo, Reveal } from "./ui";

/** Fill in before the demo. */
const TEAM = ["Person 1 · BatchRegistry", "Person 2 · Custody", "Person 3 · SerialsAndRecall"];

export function CtaBand({ onScan, onConnect }: { onScan: () => void; onConnect: () => void }) {
  return (
    <section className="pb-20 md:pb-28">
      <div className="container-page">
        <Reveal>
          <div className="relative overflow-hidden rounded-[32px] bg-lime px-6 py-14 text-center sm:px-12 md:py-20">
            <div className="grid-bg pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
            <div className="relative">
              <h2 className="text-[34px] leading-[1.05] font-semibold tracking-[-0.03em] text-balance md:text-[52px]">Check any box in seconds.</h2>
              <p className="mx-auto mt-4 max-w-lg text-[17px] text-ink-soft">Point your phone at the QR code on the box. If something is wrong, you will know before you take it.</p>
              <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                <Button size="lg" onClick={onScan}>
                  <QrCode className="size-4" /> Scan a box
                </Button>
                <Button size="lg" variant="secondary" onClick={onConnect} className="!border-ink/15 !bg-white/60 hover:!bg-white">
                  <Wallet className="size-4" /> I am an organisation <ArrowRight className="size-4" />
                </Button>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Footer() {
  const chainId = deployed?.chainId ?? SEPOLIA_CHAIN_ID;
  const explorer = chainId === SEPOLIA_CHAIN_ID ? "https://sepolia.etherscan.io/address/" : undefined;
  const contracts = (["BatchRegistry", "Custody", "SerialsAndRecall"] as const).map((name) => ({ name, address: deployed?.[name].address }));

  return (
    <footer className="border-t border-line bg-white">
      <div className="container-page grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.3fr_0.8fr_1.6fr_1.1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-[14.5px] leading-relaxed text-muted">Anti-counterfeit verification for medicines, built on a public blockchain.</p>
        </div>
        <div>
          <p className="eyebrow !text-faint">Network</p>
          <p className="mt-3 font-medium">{networkName(chainId)}</p>
          <p className="font-mono text-[13px] text-muted">chain id {chainId}</p>
        </div>
        <div>
          <p className="eyebrow !text-faint">Contracts</p>
          <ul className="mt-3 space-y-2 text-[14px]">
            {contracts.map((c) => (
              <li key={c.name} className="flex flex-wrap items-center justify-between gap-x-3">
                <span className="font-medium">{c.name}</span>
                {c.address && explorer ? (
                  <a href={explorer + c.address} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[12.5px] text-leaf hover:underline">
                    {shortHex(c.address)} <ExternalLink className="size-3" />
                  </a>
                ) : (
                  <span className="font-mono text-[12.5px] text-faint">{c.address ? shortHex(c.address) : "not deployed yet"}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="eyebrow !text-faint">Team</p>
          <ul className="mt-3 space-y-1.5 text-[14px] text-ink-soft">
            {TEAM.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <p className="container-page py-5 text-[13px] text-faint">Student project · test network only · never send real funds.</p>
      </div>
    </footer>
  );
}
