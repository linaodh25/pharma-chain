import { ArrowDownUp, Boxes, PackagePlus, Search } from "lucide-react";
import { useState } from "react";
import { formatDate, shortHex } from "../lib/batch";
import { sameAddress, type Identity } from "../lib/identity";
import { batchPath, Link, navigate, REGISTER_PATH } from "../lib/router";
import { source } from "../lib/source";
import type { BatchDetails, BatchStatus } from "../lib/types";
import { BatchStatusChip, DemoBanner, Empty, LoadError, Skeleton, usePageTitle, useLoad, walletGate, WorkspaceHeader, type WalletApi } from "./workspace";

const name = (a: string) => source.nameOf(a) ?? shortHex(a);

/** Which batches a role is concerned with (Website spec A2). */
export function scopeBatches(all: BatchDetails[], identity: Pick<Identity, "address" | "roles">): BatchDetails[] {
  const me = identity.address;
  if (identity.roles.includes("Regulator")) return all;
  return all.filter((d) => sameAddress(d.batch?.manufacturer, me) || sameAddress(d.batch?.currentOwner, me) || sameAddress(d.pending?.to, me));
}

export function BatchesPage({ wallet, onConnect, identity }: { wallet: WalletApi; onConnect: () => void; identity: Identity }) {
  usePageTitle("Batches");
  const gate = walletGate(wallet, onConnect, ["REGULATOR", "MANUFACTURER", "DISTRIBUTOR", "PHARMACY"], "Connect the wallet of your organisation to see its batches.");
  const scope = identity.roles.includes("Regulator")
    ? "All batches on the blockchain."
    : identity.roles.includes("Manufacturer")
      ? "Batches you registered, with who holds them now."
      : "Batches in your inventory, and batches on their way to you.";
  return (
    <div>
      <WorkspaceHeader eyebrow="Inventory" title="Batches" intro={scope} />
      <DemoBanner>Switch organisation in the account menu to see another inventory.</DemoBanner>
      {gate ?? <BatchList identity={identity} />}
    </div>
  );
}

function BatchList({ identity }: { identity: Identity }) {
  const data = useLoad(() => source.listBatches());
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<BatchStatus | "ALL">("ALL");
  const [asc, setAsc] = useState(true);

  if (data === "error") return <div className="mt-8"><LoadError /></div>;
  if (!data) return <Skeleton className="mt-8 h-72" />;

  const scoped = scopeBatches(data, identity);
  const needle = q.trim().toLowerCase();
  const rows = scoped
    .filter((d) => status === "ALL" || d.status === status)
    .filter((d) => !needle || d.batch!.batchNumber.toLowerCase().includes(needle) || d.batch!.drugName.toLowerCase().includes(needle))
    .sort((a, b) => (asc ? 1 : -1) * (a.batch!.expiryDate - b.batch!.expiryDate));
  const counts = (s: BatchStatus) => scoped.filter((d) => d.status === s).length;

  return (
    <div className="mt-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" />
          <input className="field !pl-10" placeholder="Search by batch number or medicine" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search batches" />
        </label>
        <select className="field sm:!w-52" value={status} onChange={(e) => setStatus(e.target.value as BatchStatus | "ALL")} aria-label="Filter by status">
          <option value="ALL">All statuses ({scoped.length})</option>
          <option value="GENUINE">Genuine ({counts("GENUINE")})</option>
          <option value="RECALLED">Recalled ({counts("RECALLED")})</option>
          <option value="EXPIRED">Expired ({counts("EXPIRED")})</option>
        </select>
        {identity.roles.includes("Manufacturer") && (
          <Link href={REGISTER_PATH} className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-ink px-5 text-[15px] font-medium text-white hover:bg-ink-soft">
            <PackagePlus className="size-4" /> Register
          </Link>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="mt-5">
          <Empty icon={Boxes} title={scoped.length ? "No batch matches" : "No batches yet"} text={scoped.length ? "Change the search or the status filter." : "Batches you register or receive will be listed here."} />
        </div>
      ) : (
        <>
          {/* Phone: cards */}
          <ul className="mt-5 space-y-3 md:hidden">
            {rows.map((d) => (
              <li key={d.batchId}>
                <Link href={batchPath(d.batchId)} className="block rounded-2xl border border-line bg-white p-4 hover:border-leaf">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{d.batch!.drugName}</p>
                      <p className="font-mono text-[12.5px] text-muted">{d.batch!.batchNumber}</p>
                    </div>
                    <BatchStatusChip status={d.status} />
                  </div>
                  <p className="mt-2 text-[13px] text-muted">
                    Held by {name(d.batch!.currentOwner)} · expires {formatDate(d.batch!.expiryDate)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          {/* Desktop: table */}
          <div className="mt-5 hidden overflow-x-auto rounded-3xl border border-line bg-white md:block">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-line text-[12.5px] text-faint">
                <tr>
                  <th className="px-5 py-3 font-medium">Medicine</th>
                  <th className="px-4 py-3 font-medium">Manufacturer</th>
                  <th className="px-4 py-3 font-medium">Current owner</th>
                  <th className="px-4 py-3 font-medium">
                    <button onClick={() => setAsc((x) => !x)} className="inline-flex items-center gap-1 hover:text-ink" aria-label="Sort by expiry date">
                      Expires <ArrowDownUp className="size-3.5" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Serials</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((d) => (
                  <tr key={d.batchId} className="cursor-pointer hover:bg-canvas" onClick={() => navigate(batchPath(d.batchId))}>
                    <td className="px-5 py-3">
                      <Link href={batchPath(d.batchId)} className="font-medium hover:underline">
                        {d.batch!.drugName}
                      </Link>
                      <span className="block font-mono text-[12.5px] text-muted">{d.batch!.batchNumber}</span>
                    </td>
                    <td className="px-4 py-3">{name(d.batch!.manufacturer)}</td>
                    <td className="px-4 py-3">
                      {name(d.batch!.currentOwner)}
                      {d.pending && <span className="block text-[12.5px] text-warn">→ {name(d.pending.to)} (pending)</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{formatDate(d.batch!.expiryDate)}</td>
                    <td className="px-4 py-3">
                      <BatchStatusChip status={d.status} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{d.serialsSet ? <span className="text-ok">Set</span> : <span className="text-faint">Not set</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
