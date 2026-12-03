import { AlertTriangle, Cpu, ExternalLink, Power } from "lucide-react";
import { useState } from "react";
import { explorerAddress, isDemo, setModule } from "../lib/actions";
import { deployed, networkName, SEPOLIA_CHAIN_ID } from "../lib/chain";
import { source } from "../lib/source";
import type { ModuleInfo } from "../lib/types";
import { Button } from "./ui";
import { DemoBanner, DoneNotice, LoadError, Panel, Skeleton, Summary, TxDialog, usePageTitle, useLoad, walletGate, WorkspaceHeader, type WalletApi } from "./workspace";

const WHAT: Record<ModuleInfo["name"], { role: string; off: string }> = {
  Custody: { role: "Moves batches between owners (initiate, accept, cancel transfers).", off: "Disabling Custody stops all transfers: no batch can change owner." },
  SerialsAndRecall: { role: "Serial numbers, sales of boxes, recalls.", off: "Disabling SerialsAndRecall stops all recalls and un-recalls." },
};

export function SystemPage({ wallet, onConnect }: { wallet: WalletApi; onConnect: () => void }) {
  usePageTitle("System");
  const gate = walletGate(wallet, onConnect, "REGULATOR", "Modules are managed by the regulator's wallet.");
  return (
    <div>
      <WorkspaceHeader eyebrow="Regulator" title="System" intro="Which contracts may change batch data in the registry. Only allowed modules can change an owner or a status." />
      <DemoBanner>The addresses below are fictional until the contracts are deployed.</DemoBanner>
      {gate ?? <Modules />}
    </div>
  );
}

function ContractLine({ label, address }: { label: string; address: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
      <span className="font-medium">{label}</span>
      <span className="flex items-center gap-2 font-mono text-[13px] break-all text-muted">
        {address}
        {explorerAddress && (
          <a href={explorerAddress + address} target="_blank" rel="noreferrer" className="text-leaf" aria-label={`${label} on Etherscan`}>
            <ExternalLink className="size-3.5" />
          </a>
        )}
      </span>
    </div>
  );
}

function Modules() {
  const data = useLoad(() => source.system());
  const [change, setChange] = useState<ModuleInfo>();
  const [done, setDone] = useState<{ text: string; hash?: string }>();
  const chainId = deployed?.chainId ?? SEPOLIA_CHAIN_ID;

  if (data === "error") return <div className="mt-8"><LoadError /></div>;
  if (!data) return <Skeleton className="mt-8 h-64" />;

  return (
    <div className="mt-8 space-y-6">
      {done && <DoneNotice text={done.text} hash={done.hash} onClose={() => setDone(undefined)} />}
      <Panel title="Contracts" subtitle={`Network: ${isDemo ? "demo (not deployed yet)" : `${networkName(chainId)} · chain id ${chainId}`}`}>
        <div className="divide-y divide-line text-[14.5px]">
          <ContractLine label="BatchRegistry" address={data.registry} />
          {data.modules.map((m) => (
            <ContractLine key={m.name} label={m.name} address={m.address} />
          ))}
        </div>
      </Panel>

      <div className="grid gap-6 md:grid-cols-2">
        {data.modules.map((m) => (
          <Panel
            key={m.name}
            title={m.name}
            subtitle={WHAT[m.name].role}
            action={
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold uppercase ring-1 ${m.allowed ? "bg-ok-bg text-ok ring-ok/20" : "bg-bad-bg text-bad ring-bad/20"}`}>
                <span className={`size-1.5 rounded-full ${m.allowed ? "bg-ok" : "bg-bad"}`} /> {m.allowed ? "Allowed" : "Disabled"}
              </span>
            }
          >
            <Button variant={m.allowed ? "secondary" : "primary"} size="sm" onClick={() => setChange(m)}>
              <Power className="size-4" /> {m.allowed ? "Disable module" : "Allow module"}
            </Button>
          </Panel>
        ))}
      </div>

      <TxDialog
        open={!!change}
        onClose={() => setChange(undefined)}
        title={change?.allowed ? `Disable ${change?.name}?` : `Allow ${change?.name}?`}
        confirmLabel={change?.allowed ? "Disable" : "Allow"}
        pendingLabel="Saving…"
        danger={change?.allowed}
        run={(onSent) => setModule(change!.address, !change!.allowed, onSent)}
        onDone={(hash) => {
          const m = change!;
          setChange(undefined);
          setDone({ text: `${m.name} is now ${m.allowed ? "disabled" : "allowed"}.`, hash });
        }}
      >
        {change && (
          <>
            <dl className="mt-5 space-y-2.5 rounded-2xl bg-canvas p-4 text-[14.5px]">
              <Summary k="Call" v={<span className="font-mono text-[13px]">setModule(…, {String(!change.allowed)})</span>} />
              <Summary k="Module" v={change.name} />
            </dl>
            {change.allowed && (
              <p className="mt-4 flex gap-2 text-[14px] text-bad">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" /> {WHAT[change.name].off}
              </p>
            )}
          </>
        )}
      </TxDialog>
      <p className="flex items-center gap-2 text-[13px] text-faint">
        <Cpu className="size-3.5" /> Module status is read with isModule(address) on BatchRegistry; changes emit ModuleSet.
      </p>
    </div>
  );
}
