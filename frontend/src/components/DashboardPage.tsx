import { AlertTriangle, ArrowRight, Ban, Inbox, PackagePlus, QrCode, ShoppingBag, Truck, UserPlus } from "lucide-react";
import type { ReactNode } from "react";
import { formatDate, shortHex } from "../lib/batch";
import { sameAddress, type Identity } from "../lib/identity";
import { batchPath, Link, RECALLS_PATH, REGISTER_PATH, serialsPath, withBatch } from "../lib/router";
import { source } from "../lib/source";
import type { ActivityEvent, BatchDetails, RoleHolder, RoleLabel } from "../lib/types";
import { ACTIVITY_LABEL, describe, scopeActivity } from "./ActivityPage";
import { RoleBadge } from "./AppShell";
import { BatchStatusChip, DemoBanner, Empty, LoadError, Panel, Skeleton, TxLink, usePageTitle, useLoad, walletGate, WorkspaceHeader, type WalletApi } from "./workspace";

const DAY = 86_400;
const name = (a: string) => source.nameOf(a) ?? shortHex(a);
const now = () => Math.floor(Date.now() / 1000);
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function DashboardPage({ wallet, onConnect, identity }: { wallet: WalletApi; onConnect: () => void; identity: Identity }) {
  usePageTitle("Dashboard");
  const gate = walletGate(wallet, onConnect, ["REGULATOR", "MANUFACTURER", "DISTRIBUTOR", "PHARMACY"], "Connect the wallet of your organisation to open its workspace.");
  return (
    <div>
      <WorkspaceHeader
        eyebrow="Dashboard"
        title={identity.name ?? "Your workspace"}
        intro={
          <span className="inline-flex flex-wrap items-center gap-2">
            {identity.address && <span className="font-mono text-[14px]">{shortHex(identity.address)}</span>}
            {identity.roles.map((r) => (
              <RoleBadge key={r} role={r} />
            ))}
          </span>
        }
      />
      <DemoBanner>Use the account menu to act as another organisation and see its dashboard.</DemoBanner>
      {gate ?? <Dashboard identity={identity} />}
    </div>
  );
}

function Dashboard({ identity }: { identity: Identity }) {
  const data = useLoad(() => Promise.all([source.listBatches(), source.activity(), source.roleHolders()]));
  if (data === "error") return <div className="mt-8"><LoadError /></div>;
  if (!data) return <Skeleton className="mt-8 h-80" />;
  const [batches, events, holders] = data;
  const me = identity.address!;
  const recent = scopeActivity(events, identity, batches).slice(0, 10);

  return (
    <div className="mt-8 space-y-8">
      {identity.roles.includes("Regulator") && <Regulator batches={batches} events={events} holders={holders} />}
      {identity.roles.includes("Manufacturer") && <Manufacturer me={me} batches={batches} />}
      {identity.roles.includes("Distributor") && <Distributor me={me} batches={batches} />}
      {identity.roles.includes("Pharmacy") && <Pharmacy me={me} batches={batches} events={events} />}
      <Panel title="Recent activity" subtitle="The last 10 events that concern you." action={<MoreLink href="/app/activity">Activity log</MoreLink>}>
        <RecentList events={recent} batches={batches} />
      </Panel>
    </div>
  );
}

function Section({ role, children, actions }: { role: RoleLabel; children: ReactNode; actions: ReactNode }) {
  return (
    <section aria-label={`${role} overview`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <RoleBadge role={role} />
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
      {children}
    </section>
  );
}

function Counters({ items }: { items: { label: string; value: number; tone?: "bad" | "warn" | "ok" }[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map((c) => (
        <div key={c.label} className="rounded-2xl border border-line bg-white p-4">
          <p className={`text-[30px] leading-none font-semibold tracking-tight tabular-nums ${c.tone === "bad" && c.value ? "text-bad" : c.tone === "warn" && c.value ? "text-warn" : c.tone === "ok" ? "text-ok" : ""}`}>{c.value}</p>
          <p className="mt-1.5 text-[13px] text-muted">{c.label}</p>
        </div>
      ))}
    </div>
  );
}

function Action({ href, icon: Icon, children }: { href: string; icon: typeof Ban; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3.5 text-[13.5px] font-medium hover:bg-mint">
      <Icon className="size-4 text-leaf" /> {children}
    </Link>
  );
}

function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-[13.5px] text-leaf hover:underline">
      {children} <ArrowRight className="size-3.5" />
    </Link>
  );
}

function AlertLine({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex gap-2 rounded-2xl bg-bad-bg px-4 py-3 text-[14px] text-bad">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" /> <span>{children}</span>
    </p>
  );
}

function BatchRows({ list, empty, right }: { list: BatchDetails[]; empty: string; right?: (d: BatchDetails) => ReactNode }) {
  if (!list.length) return <Empty title={empty} />;
  return (
    <ul className="divide-y divide-line">
      {list.map((d) => (
        <li key={d.batchId} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
          <Link href={batchPath(d.batchId)} className="min-w-0 hover:underline">
            <span className="font-medium">{d.batch!.drugName}</span> <span className="font-mono text-[13px] text-muted">{d.batch!.batchNumber}</span>
          </Link>
          <span className="flex items-center gap-2 text-[13.5px] text-muted">{right ? right(d) : <BatchStatusChip status={d.status} />}</span>
        </li>
      ))}
    </ul>
  );
}

function Regulator({ batches, events, holders }: { batches: BatchDetails[]; events: ActivityEvent[]; holders: RoleHolder[] }) {
  const count = (s: BatchDetails["status"]) => batches.filter((d) => d.status === s).length;
  const perRole = (r: RoleLabel) => holders.filter((h) => h.role === r).length;
  const recalls = events.filter((e) => e.type === "recalled" || e.type === "unrecalled").slice(0, 5);
  const regs = events.filter((e) => e.type === "registered").slice(0, 5);
  const batchNo = (id?: string) => batches.find((d) => sameAddress(d.batchId, id))?.batch?.batchNumber ?? (id ? shortHex(id) : "");
  return (
    <Section role="Regulator" actions={<><Action href="/app/users" icon={UserPlus}>Grant role</Action><Action href={RECALLS_PATH} icon={Ban}>Recall batch</Action></>}>
      <Counters items={[{ label: "Batches", value: batches.length }, { label: "Active", value: count("GENUINE"), tone: "ok" }, { label: "Recalled", value: count("RECALLED"), tone: "bad" }, { label: "Expired", value: count("EXPIRED"), tone: "warn" }]} />
      <p className="mt-3 text-[13.5px] text-muted">
        Organisations: {plural(perRole("Manufacturer"), "manufacturer")} · {plural(perRole("Distributor"), "distributor")} · {plural(perRole("Pharmacy"), "pharmacy", "pharmacies")} ·{" "}
        {plural(perRole("Regulator"), "regulator")}
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Panel title="Latest recalls">
          {recalls.length ? (
            <ul className="space-y-2 text-[14px]">
              {recalls.map((e, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span>
                    <span className={e.type === "recalled" ? "text-bad" : "text-ok"}>{ACTIVITY_LABEL[e.type]}</span> <span className="font-mono text-[13px]">{batchNo(e.batchId)}</span>
                  </span>
                  <span className="text-muted">{e.at ? formatDate(e.at) : ""}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No recall yet" />
          )}
        </Panel>
        <Panel title="Latest registrations">
          {regs.length ? (
            <ul className="space-y-2 text-[14px]">
              {regs.map((e, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">
                    {e.batchId && <Link href={batchPath(e.batchId)} className="font-mono text-[13px] text-leaf hover:underline">{batchNo(e.batchId)}</Link>} · {name(e.actors[0])}
                  </span>
                  <span className="shrink-0 text-muted">{e.at ? formatDate(e.at) : ""}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="No batch yet" />
          )}
        </Panel>
      </div>
    </Section>
  );
}

function Manufacturer({ me, batches }: { me: string; batches: BatchDetails[] }) {
  const mine = batches.filter((d) => sameAddress(d.batch?.manufacturer, me));
  const count = (s: BatchDetails["status"]) => mine.filter((d) => d.status === s).length;
  const todo = mine.filter((d) => !d.serialsSet && d.status !== "EXPIRED");
  const outgoing = batches.filter((d) => sameAddress(d.pending?.from, me));
  return (
    <Section role="Manufacturer" actions={<><Action href={REGISTER_PATH} icon={PackagePlus}>Register batch</Action>{todo[0] && <Action href={serialsPath(todo[0].batchId)} icon={QrCode}>Upload serials</Action>}</>}>
      <Counters items={[{ label: "My batches", value: mine.length }, { label: "Active", value: count("GENUINE"), tone: "ok" }, { label: "Recalled", value: count("RECALLED"), tone: "bad" }, { label: "Expired", value: count("EXPIRED"), tone: "warn" }]} />
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Panel title="Serial numbers to publish" subtitle="Batches without serials cannot be checked box by box.">
          <BatchRows list={todo} empty="Every batch has its serials" right={(d) => <Link href={serialsPath(d.batchId)} className="text-leaf hover:underline">Add serials →</Link>} />
        </Panel>
        <Panel title="Outgoing transfers" subtitle="Waiting for the receiver to accept." action={<MoreLink href="/app/transfers">Transfers</MoreLink>}>
          <BatchRows list={outgoing} empty="No outgoing transfer" right={(d) => <>to {name(d.pending!.to)}</>} />
        </Panel>
      </div>
    </Section>
  );
}

function Distributor({ me, batches }: { me: string; batches: BatchDetails[] }) {
  const stock = batches.filter((d) => sameAddress(d.batch?.currentOwner, me));
  const incoming = batches.filter((d) => sameAddress(d.pending?.to, me));
  const soon = stock.filter((d) => d.status === "GENUINE" && d.batch!.expiryDate - now() < 90 * DAY);
  const recalled = stock.filter((d) => d.status === "RECALLED");
  return (
    <Section role="Distributor" actions={<><Action href="/app/transfers" icon={Inbox}>Accept</Action><Action href="/app/transfers" icon={Truck}>New transfer</Action></>}>
      {recalled.length > 0 && <AlertLine>You hold {recalled.length} recalled batch{recalled.length > 1 ? "es" : ""}: {recalled.map((d) => d.batch!.batchNumber).join(", ")}. Do not ship them.</AlertLine>}
      <div className={recalled.length ? "mt-4" : ""}>
        <Counters items={[{ label: "Batches in inventory", value: stock.length }, { label: "Incoming to accept", value: incoming.length, tone: "warn" }, { label: "Expiring within 90 days", value: soon.length, tone: "warn" }, { label: "Recalled in stock", value: recalled.length, tone: "bad" }]} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Panel title="Incoming transfers" action={<MoreLink href="/app/transfers">Transfers</MoreLink>}>
          <BatchRows list={incoming} empty="No incoming transfers" right={(d) => <>from {name(d.pending!.from)}</>} />
        </Panel>
        <Panel title="Expiring within 90 days">
          <BatchRows list={soon} empty="Nothing expires soon" right={(d) => <>{formatDate(d.batch!.expiryDate)}</>} />
        </Panel>
      </div>
    </Section>
  );
}

function Pharmacy({ me, batches, events }: { me: string; batches: BatchDetails[]; events: ActivityEvent[] }) {
  const stock = batches.filter((d) => sameAddress(d.batch?.currentOwner, me));
  const incoming = batches.filter((d) => sameAddress(d.pending?.to, me));
  const blocked = stock.filter((d) => d.status !== "GENUINE");
  const sold = events.filter((e) => e.type === "sold" && sameAddress(e.actors[0], me)).length;
  return (
    <Section role="Pharmacy" actions={<><Action href="/app/dispense" icon={ShoppingBag}>Dispense</Action><Action href="/app/transfers" icon={Inbox}>Accept</Action></>}>
      {blocked.length > 0 && (
        <AlertLine>
          Do not dispense: {blocked.map((d) => `${d.batch!.batchNumber} (${d.status === "RECALLED" ? "recalled" : "expired"})`).join(", ")}.
        </AlertLine>
      )}
      <div className={blocked.length ? "mt-4" : ""}>
        <Counters items={[{ label: "Batches in stock", value: stock.length }, { label: "Boxes sold", value: sold, tone: "ok" }, { label: "Incoming to accept", value: incoming.length, tone: "warn" }, { label: "Recalled or expired", value: blocked.length, tone: "bad" }]} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Panel title="Incoming transfers" action={<MoreLink href="/app/transfers">Transfers</MoreLink>}>
          <BatchRows list={incoming} empty="No incoming transfers" right={(d) => <>from {name(d.pending!.from)}</>} />
        </Panel>
        <Panel title="Stock">
          <BatchRows
            list={stock}
            empty="No batch in stock"
            right={(d) =>
              d.status === "GENUINE" ? (
                <Link href={withBatch("/app/dispense", d.batchId)} className="text-leaf hover:underline">
                  Dispense →
                </Link>
              ) : (
                <BatchStatusChip status={d.status} />
              )
            }
          />
        </Panel>
      </div>
    </Section>
  );
}

function RecentList({ events, batches }: { events: ActivityEvent[]; batches: BatchDetails[] }) {
  if (!events.length) return <Empty title="Nothing yet" />;
  const batchNo = (id?: string) => batches.find((d) => sameAddress(d.batchId, id))?.batch?.batchNumber;
  return (
    <ol className="divide-y divide-line text-[14px]">
      {events.map((e, i) => (
        <li key={i} className="grid gap-0.5 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[100px_150px_minmax(0,1fr)_auto] sm:gap-3">
          <span className="text-[13px] text-muted">{e.at ? formatDate(e.at) : "–"}</span>
          <span className="font-medium">{ACTIVITY_LABEL[e.type]}</span>
          <span className="min-w-0 truncate text-ink-soft">
            {e.batchId && <span className="mr-1.5 font-mono text-[13px]">{batchNo(e.batchId)}</span>}
            {describe(e)}
          </span>
          <span>{e.tx && <TxLink hash={e.tx} label="" />}</span>
        </li>
      ))}
    </ol>
  );
}
