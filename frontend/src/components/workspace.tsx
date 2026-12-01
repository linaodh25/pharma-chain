import { AlertTriangle, CircleAlert, ExternalLink, FlaskConical, Loader2, Lock, Wallet } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { demoIdentity, explorerTx, isDemo } from "../lib/actions";
import { shortHex } from "../lib/batch";
import { networkName } from "../lib/chain";
import type { useWallet } from "../lib/wallet";
import { Address, Button } from "./ui";

/** Building blocks shared by the manufacturer / distributor / pharmacy workspace pages. */
export type WalletApi = ReturnType<typeof useWallet>;
export type Tx = { step: "idle" } | { step: "wallet" } | { step: "pending"; hash?: string } | { step: "error"; message: string };

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · PharmaChain`;
    return () => {
      document.title = "PharmaChain · Verify your medicine";
    };
  }, [title]);
}

export function WorkspaceHeader({ title, intro, children }: { title: string; intro: ReactNode; children?: ReactNode }) {
  return (
    <>
      <p className="eyebrow">Manufacturer workspace</p>
      <h1 className="mt-2 text-[34px] leading-[1.05] font-semibold tracking-[-0.03em] md:text-[44px]">{title}</h1>
      <p className="mt-3 max-w-2xl text-[16px] text-muted">{intro}</p>
      {children}
    </>
  );
}

export function DemoBanner({ children }: { children: ReactNode }) {
  if (!isDemo) return null;
  return (
    <div className="mt-6 flex items-start gap-3 rounded-2xl border border-warn/25 bg-warn-bg px-4 py-3 text-[14px] text-ink-soft">
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-warn" />
      <p>
        <span className="font-medium text-warn">Demo mode.</span> You are acting as <span className="font-medium">{demoIdentity.name}</span>. {children}
      </p>
    </div>
  );
}

/** Wallet checks for a page that needs a given role (none in demo mode). Returns null when allowed. */
export function walletGate(wallet: WalletApi, onConnect: () => void, role: "MANUFACTURER", why: string): ReactNode {
  if (isDemo) return null;
  const { state } = wallet;
  if (state.status !== "connected") return <Gate icon={Wallet} title="Connect your wallet" text={why} action={<Button onClick={onConnect}>Connect wallet</Button>} />;
  if (state.chainId !== wallet.targetChainId)
    return <Gate icon={AlertTriangle} title={`Please switch to ${networkName(wallet.targetChainId)}`} text="Your wallet is on another network." action={<Button onClick={wallet.switchNetwork}>Switch network</Button>} />;
  if (!state.roles?.includes(role))
    return <Gate icon={Lock} title="This page is for manufacturers" text="Your wallet does not have the Manufacturer role. Ask the regulator to register your organisation." action={<Address address={state.address!} className="text-[14px]" />} />;
  return null;
}

export function Gate({ icon: Icon, title, text, action }: { icon: typeof Wallet; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="mt-8 flex flex-col items-center rounded-3xl border border-line bg-white px-6 py-14 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-mint text-leaf">
        <Icon className="size-6" />
      </span>
      <p className="mt-4 text-[19px] font-semibold">{title}</p>
      <p className="mt-1 max-w-md text-[15px] text-muted">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Field({ label, hint, hintTone, error, className = "", children }: { label: string; hint?: string; hintTone?: "ok"; error?: string; className?: string; children: ReactNode }) {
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

export function Summary({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right font-medium">{v}</dd>
    </div>
  );
}

/** Error and "waiting for the network" lines shown inside a confirm dialog. */
export function TxNotice({ tx }: { tx: Tx }) {
  if (tx.step === "error")
    return (
      <p role="alert" className="mt-4 flex gap-2 rounded-xl bg-bad-bg px-3.5 py-3 text-[14px] text-bad">
        <CircleAlert className="mt-0.5 size-4 shrink-0" /> {tx.message}
      </p>
    );
  if (tx.step === "pending")
    return (
      <p className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-mint px-3.5 py-3 text-[14px]">
        <Loader2 className="size-4 animate-spin text-leaf" /> Waiting for the network to confirm…
        {tx.hash && explorerTx && (
          <a href={explorerTx + tx.hash} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[12.5px] text-leaf hover:underline">
            {shortHex(tx.hash)} <ExternalLink className="size-3" />
          </a>
        )}
      </p>
    );
  return null;
}

export function TxLink({ hash, label = "transaction" }: { hash?: string; label?: string }) {
  if (!hash || !explorerTx) return null;
  return (
    <a href={explorerTx + hash} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[12.5px] text-leaf hover:underline">
      {label} {shortHex(hash)} <ExternalLink className="size-3" />
    </a>
  );
}

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
