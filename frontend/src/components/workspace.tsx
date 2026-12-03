import { AlertTriangle, Check, CircleAlert, ExternalLink, FlaskConical, Inbox, Loader2, Lock, Wallet, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { demoIdentity, explainError, explorerTx, isDemo } from "../lib/actions";
import { demoActorRoles, demoActors, setDemoActor } from "../lib/demo";
import { shortHex } from "../lib/batch";
import { networkName } from "../lib/chain";
import type { RoleName, useWallet } from "../lib/wallet";
import { useDataVersion } from "../lib/router";
import type { BatchStatus } from "../lib/types";
import type { Tone } from "../lib/verdict";
import { Dialog } from "./Modals";
import { Address, Button, StatusChip } from "./ui";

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

export function WorkspaceHeader({ title, intro, eyebrow = "Manufacturer workspace", children }: { title: string; intro: ReactNode; eyebrow?: string; children?: ReactNode }) {
  return (
    <>
      <p className="eyebrow">{eyebrow}</p>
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
export function walletGate(wallet: WalletApi, onConnect: () => void, role: RoleName | RoleName[], why: string): ReactNode {
  const allowed: RoleName[] = Array.isArray(role) ? role : [role];
  const names = allowed.map((r) => r[0] + r.slice(1).toLowerCase());
  const title = `This page is for ${names.map((n) => (n === "Pharmacy" ? "pharmacies" : n.toLowerCase() + "s")).join(" and ")}`;
  if (isDemo) {
    if (demoActorRoles().some((r) => allowed.includes(r.toUpperCase() as RoleName))) return null;
    const other = demoActors().find((a) => a.roles.some((r) => allowed.includes(r.toUpperCase() as RoleName)));
    return (
      <Gate
        icon={Lock}
        title={title}
        text={`In this demo you are acting as ${demoIdentity.name}, which does not have the ${names.join(" or ")} role. Switch organisation to try this page.`}
        action={other && <Button onClick={() => setDemoActor(other.address)}>Act as {other.name}</Button>}
      />
    );
  }
  const { state } = wallet;
  if (state.status !== "connected") return <Gate icon={Wallet} title="Connect your wallet" text={why} action={<Button onClick={onConnect}>Connect wallet</Button>} />;
  if (state.chainId !== wallet.targetChainId)
    return <Gate icon={AlertTriangle} title={`Please switch to ${networkName(wallet.targetChainId)}`} text="Your wallet is on another network." action={<Button onClick={wallet.switchNetwork}>Switch network</Button>} />;
  if (!allowed.some((r) => state.roles?.includes(r))) {
    return (
      <Gate
        icon={Lock}
        title={title}
        text={`Your wallet does not have the ${names.join(" or ")} role. Ask the regulator to register your organisation.`}
        action={<Address address={state.address!} className="text-[14px]" />}
      />
    );
  }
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

/** Loads data for a page and reloads it after every write action (lists, counters, badges). */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[] = []): T | "error" | undefined {
  const [data, setData] = useState<T | "error">();
  const version = useDataVersion();
  useEffect(() => {
    let live = true;
    load()
      .then((d) => live && setData(d))
      .catch(() => live && setData("error"));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...deps]);
  return data;
}

const STATUS_CHIP: Record<BatchStatus, { tone: Tone; label: string }> = {
  GENUINE: { tone: "genuine", label: "Genuine" },
  RECALLED: { tone: "recalled", label: "Recalled" },
  EXPIRED: { tone: "expired", label: "Expired" },
  NOT_FOUND: { tone: "notfound", label: "Not found" },
};
export function BatchStatusChip({ status }: { status: BatchStatus }) {
  return <StatusChip tone={STATUS_CHIP[status].tone}>{STATUS_CHIP[status].label}</StatusChip>;
}

export function Panel({ title, subtitle, action, children, className = "" }: { title: string; subtitle?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-3xl border border-line bg-white p-5 sm:p-6 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>
          {subtitle && <p className="mt-1 text-[14px] text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** Clear empty state instead of a blank table (Website spec, section 5). */
export function Empty({ icon: Icon = Inbox, title, text }: { icon?: typeof Wallet; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line px-4 py-8 text-center">
      <Icon className="size-6 text-faint" />
      <p className="mt-2 text-[15px] font-medium">{title}</p>
      {text && <p className="mt-0.5 max-w-sm text-[13.5px] text-muted">{text}</p>}
    </div>
  );
}

export function LoadError() {
  return (
    <p role="alert" className="flex gap-2 rounded-xl bg-bad-bg px-3.5 py-3 text-[14px] text-bad">
      <CircleAlert className="mt-0.5 size-4 shrink-0" /> Could not reach the blockchain. Check your connection and try again.
    </p>
  );
}

export function Skeleton({ className = "h-40" }: { className?: string }) {
  return <div className={`animate-pulse rounded-2xl bg-mint/70 ${className}`} aria-label="Loading" />;
}

/**
 * Confirm dialog for one write action (Website spec, section 5): plain summary → "Confirm in
 * MetaMask" → pending with transaction link → confirmed or failed. The button is disabled while
 * the transaction is pending, so it cannot be sent twice.
 */
export function TxDialog({
  open,
  onClose,
  title,
  children,
  confirmLabel,
  pendingLabel,
  danger,
  disabled,
  run,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  danger?: boolean;
  disabled?: boolean;
  run: (onSent: (hash?: string) => void) => Promise<{ txHash?: string }>;
  onDone: (txHash?: string) => void;
}) {
  const [tx, setTx] = useState<Tx>({ step: "idle" });
  useEffect(() => {
    if (open) setTx({ step: "idle" });
  }, [open]);
  const busy = tx.step === "wallet" || tx.step === "pending";

  async function go() {
    setTx({ step: "wallet" });
    try {
      const res = await run((hash) => setTx({ step: "pending", hash }));
      setTx({ step: "idle" });
      onDone(res.txHash);
    } catch (e) {
      setTx({ step: "error", message: explainError(e) });
    }
  }

  return (
    <Dialog open={open} onClose={() => !busy && onClose()} title={title}>
      {children}
      <TxNotice tx={tx} />
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={go} disabled={busy || disabled} className={danger ? "bg-bad! hover:opacity-90" : ""}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {tx.step === "wallet" ? (isDemo ? "Signing…" : "Confirm in MetaMask…") : tx.step === "pending" ? pendingLabel : isDemo ? `${confirmLabel} (demo)` : confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

/** Green "done" line shown after a successful action, with the transaction link. */
export function DoneNotice({ text, hash, onClose }: { text: ReactNode; hash?: string; onClose?: () => void }) {
  return (
    <p role="status" className="flex items-start gap-2 rounded-xl bg-ok-bg px-3.5 py-3 text-[14px] text-ok">
      <Check className="mt-0.5 size-4 shrink-0" />
      <span className="flex-1">
        {text} <TxLink hash={hash} />
      </span>
      {onClose && (
        <button onClick={onClose} aria-label="Dismiss" className="-my-1 rounded-full p-1 hover:bg-ok/10">
          <X className="size-4" />
        </button>
      )}
    </p>
  );
}
