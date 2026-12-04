import { Activity, Download } from "lucide-react";
import { useState } from "react";
import { formatDate, shortHex } from "../lib/batch";
import { sameAddress, type Identity } from "../lib/identity";
import { batchPath, Link } from "../lib/router";
import { source } from "../lib/source";
import type { ActivityEvent, ActivityType, BatchDetails } from "../lib/types";
import { Button } from "./ui";
import { DemoBanner, download, Empty, LoadError, Skeleton, TxLink, usePageTitle, useLoad, walletGate, WorkspaceHeader, type WalletApi } from "./workspace";

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  registered: "Batch registered",
  serials: "Serials published",
  "transfer-started": "Transfer started",
  "transfer-accepted": "Transfer accepted",
  "transfer-cancelled": "Transfer cancelled",
  sold: "Box sold",
  recalled: "Recalled",
  unrecalled: "Recall lifted",
  "role-granted": "Role granted",
  "role-revoked": "Role revoked",
  module: "Module changed",
};

const name = (a: string) => source.nameOf(a) ?? shortHex(a);

/** The regulator sees everything; the others see the events that involve their address. */
export function scopeActivity(events: ActivityEvent[], identity: Pick<Identity, "address" | "roles">, batches: BatchDetails[] = []): ActivityEvent[] {
  if (identity.roles.includes("Regulator")) return events;
  const mine = new Set(batches.filter((d) => sameAddress(d.batch?.manufacturer, identity.address) || sameAddress(d.batch?.currentOwner, identity.address)).map((d) => d.batchId.toLowerCase()));
  return events.filter((e) => e.actors.some((a) => sameAddress(a, identity.address)) || (e.batchId && mine.has(e.batchId.toLowerCase()) && e.type !== "sold"));
}

/** "Helix Pharma → Atlas Distribution" style text for one event. */
export function describe(e: ActivityEvent): string {
  const [a, b] = e.actors;
  switch (e.type) {
    case "transfer-started":
      return b ? `${name(a)} → ${name(b)}` : name(a);
    case "transfer-accepted":
      return b ? `${name(b)} → ${name(a)}` : name(a);
    case "role-granted":
    case "role-revoked":
      return `${e.detail} · ${name(b)} (by ${name(a)})`;
    case "module":
      return `${e.detail} (by ${name(a)})`;
    case "sold":
      return `${name(a)}${e.detail ? ` · serial ${e.detail}` : ""}`;
    default:
      return name(a);
  }
}

export function ActivityPage({ wallet, onConnect, identity }: { wallet: WalletApi; onConnect: () => void; identity: Identity }) {
  usePageTitle("Activity log");
  const gate = walletGate(wallet, onConnect, ["REGULATOR", "MANUFACTURER", "DISTRIBUTOR", "PHARMACY"], "Connect the wallet of your organisation to see its activity.");
  return (
    <div>
      <WorkspaceHeader
        eyebrow="Audit trail"
        title="Activity log"
        intro={identity.roles.includes("Regulator") ? "Every event recorded by the three contracts, newest first." : "Every on-chain event that concerns your organisation, newest first."}
      />
      <DemoBanner>Events are built from the demo data. On a real network every row links to its transaction.</DemoBanner>
      {gate ?? <Log identity={identity} />}
    </div>
  );
}

function Log({ identity }: { identity: Identity }) {
  const data = useLoad(() => Promise.all([source.activity(), source.listBatches()]));
  const [type, setType] = useState<ActivityType | "all">("all");
  const [batch, setBatch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  if (data === "error") return <div className="mt-8"><LoadError /></div>;
  if (!data) return <Skeleton className="mt-8 h-72" />;
  const [events, batches] = data;
  const batchNo = (id?: string) => batches.find((d) => sameAddress(d.batchId, id))?.batch?.batchNumber;
  const fromS = from ? Date.parse(from) / 1000 : 0;
  const toS = to ? Date.parse(to) / 1000 + 86_400 : Infinity;
  const scoped = scopeActivity(events, identity, batches);
  const rows = scoped
    .filter((e) => type === "all" || e.type === type)
    .filter((e) => !batch.trim() || (batchNo(e.batchId) ?? "").toLowerCase().includes(batch.trim().toLowerCase()))
    .filter((e) => (e.at ?? 0) >= fromS && (e.at ?? 0) < toS);

  function exportCsv() {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const lines = [
      ["date", "event", "batch_number", "batch_id", "details", "actors", "transaction"].join(","),
      ...rows.map((e) =>
        [e.at ? new Date(e.at * 1000).toISOString() : "", ACTIVITY_LABEL[e.type], batchNo(e.batchId) ?? "", e.batchId ?? "", describe(e), e.actors.join(" "), e.tx ?? ""].map((v) => esc(String(v))).join(","),
      ),
    ];
    download("pharmachain-activity.csv", lines.join("\n"), "text/csv");
  }

  return (
    <div className="mt-8">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_0.8fr_0.8fr_auto]">
        <select className="field" value={type} onChange={(e) => setType(e.target.value as ActivityType | "all")} aria-label="Event type">
          <option value="all">All events ({scoped.length})</option>
          {Object.entries(ACTIVITY_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input className="field font-mono text-[14px]" placeholder="Batch number" value={batch} onChange={(e) => setBatch(e.target.value)} aria-label="Filter by batch" />
        <input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        <Button variant="secondary" onClick={exportCsv} disabled={!rows.length}>
          <Download className="size-4" /> CSV
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="mt-5">
          <Empty icon={Activity} title="No events" text="Nothing matches these filters." />
        </div>
      ) : (
        <ol className="mt-5 divide-y divide-line rounded-3xl border border-line bg-white">
          {rows.map((e, i) => (
            <li key={i} className="grid gap-1 px-5 py-3.5 text-[14px] sm:grid-cols-[110px_170px_minmax(0,1fr)_auto] sm:items-center sm:gap-4">
              <span className="text-[13px] text-muted">{e.at ? formatDate(e.at) : "–"}</span>
              <span className="font-medium">{ACTIVITY_LABEL[e.type]}</span>
              <span className="min-w-0 text-ink-soft">
                {e.batchId && (
                  <Link href={batchPath(e.batchId)} className="mr-2 font-mono text-[13px] text-leaf hover:underline">
                    {batchNo(e.batchId) ?? shortHex(e.batchId)}
                  </Link>
                )}
                {describe(e)}
              </span>
              <span>{e.tx ? <TxLink hash={e.tx} label="" /> : null}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
