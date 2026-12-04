import { AlertTriangle, ArrowRight, Check, History, Inbox, Send, Truck, Undo2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { acceptTransfer, cancelTransfer, initiateTransfer } from "../lib/actions";
import { formatDate, shortHex } from "../lib/batch";
import { sameAddress, type Identity } from "../lib/identity";
import { batchPath, Link, queryBatch } from "../lib/router";
import { source } from "../lib/source";
import type { ActivityEvent, BatchDetails, RoleHolder, RoleLabel } from "../lib/types";
import { Address, Button } from "./ui";
import {
  BatchStatusChip,
  DemoBanner,
  DoneNotice,
  Empty,
  Field,
  LoadError,
  Skeleton,
  Summary,
  TxDialog,
  TxLink,
  usePageTitle,
  useLoad,
  walletGate,
  WorkspaceHeader,
  type WalletApi,
} from "./workspace";

type Tab = "new" | "incoming" | "outgoing" | "history";
const name = (a: string) => source.nameOf(a) ?? shortHex(a);

/** Custody._isTransferAllowed, so the form only offers receivers the contract will accept. */
export function allowedReceivers(myRoles: RoleLabel[]): RoleLabel[] {
  if (myRoles.includes("Manufacturer")) return ["Distributor", "Pharmacy"];
  if (myRoles.includes("Distributor")) return ["Pharmacy"];
  return [];
}

export function TransfersPage({ wallet, onConnect, identity }: { wallet: WalletApi; onConnect: () => void; identity: Identity }) {
  usePageTitle("Transfers");
  const gate = walletGate(wallet, onConnect, ["MANUFACTURER", "DISTRIBUTOR", "PHARMACY"], "Transfers are signed by the wallet of the sender and of the receiver.");
  return (
    <div>
      <WorkspaceHeader
        eyebrow="Custody"
        title="Transfers"
        intro="Move whole batches along the supply chain. Every handover takes two signatures: the sender starts it, the receiver accepts it when the goods arrive."
      />
      <DemoBanner>No real transaction is sent. Switch organisation in the account menu to accept a transfer as the receiver.</DemoBanner>
      {gate ?? <Transfers me={identity.address!} roles={identity.roles} />}
    </div>
  );
}

function Transfers({ me, roles }: { me: string; roles: RoleLabel[] }) {
  const sender = roles.includes("Manufacturer") || roles.includes("Distributor");
  const receiver = roles.includes("Distributor") || roles.includes("Pharmacy");
  const tabs: { id: Tab; label: string; icon: typeof Send }[] = [
    ...(sender || roles.includes("Pharmacy") ? [{ id: "new" as const, label: "New transfer", icon: Send }] : []),
    ...(receiver ? [{ id: "incoming" as const, label: "Incoming", icon: Inbox }] : []),
    ...(sender ? [{ id: "outgoing" as const, label: "Outgoing", icon: Truck }] : []),
    { id: "history", label: "History", icon: History },
  ];
  const preselected = queryBatch();
  const [tab, setTab] = useState<Tab>(preselected && sender ? "new" : receiver ? "incoming" : tabs[0].id);
  const [done, setDone] = useState<{ text: string; hash?: string }>();

  const data = useLoad(() => Promise.all([source.listBatches(), source.roleHolders(), source.activity()]));
  const [batches, holders, activity] = Array.isArray(data) ? data : [[], [], []];
  const incoming = batches.filter((d) => sameAddress(d.pending?.to, me));
  const outgoing = batches.filter((d) => sameAddress(d.pending?.from, me));

  return (
    <div className="mt-8">
      <div role="tablist" aria-label="Transfers" className="flex gap-1 overflow-x-auto rounded-full border border-line bg-white p-1">
        {tabs.map((t) => {
          const count = t.id === "incoming" ? incoming.length : t.id === "outgoing" ? outgoing.length : 0;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => (setTab(t.id), setDone(undefined))}
              className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-[14px] font-medium transition-colors ${tab === t.id ? "bg-ink text-white" : "text-ink-soft hover:bg-canvas"}`}
            >
              <t.icon className="size-4" /> {t.label}
              {count > 0 && <span className={`rounded-full px-1.5 text-[11.5px] ${tab === t.id ? "bg-lime text-ink" : "bg-mint text-leaf"}`}>{count}</span>}
            </button>
          );
        })}
      </div>

      {done && (
        <div className="mt-5">
          <DoneNotice text={done.text} hash={done.hash} onClose={() => setDone(undefined)} />
        </div>
      )}

      <div className="mt-5">
        {data === "error" ? (
          <LoadError />
        ) : !data ? (
          <Skeleton className="h-64" />
        ) : tab === "new" ? (
          <NewTransfer me={me} roles={roles} batches={batches} holders={holders} preselected={preselected} onDone={(text, hash) => (setDone({ text, hash }), setTab(sender ? "outgoing" : "history"))} />
        ) : tab === "incoming" ? (
          <Pending kind="incoming" list={incoming} onDone={(text, hash) => setDone({ text, hash })} />
        ) : tab === "outgoing" ? (
          <Pending kind="outgoing" list={outgoing} onDone={(text, hash) => setDone({ text, hash })} />
        ) : (
          <TransferHistory me={me} events={activity} batches={batches} />
        )}
      </div>
    </div>
  );
}

function NewTransfer({
  me,
  roles,
  batches,
  holders,
  preselected,
  onDone,
}: {
  me: string;
  roles: RoleLabel[];
  batches: BatchDetails[];
  holders: RoleHolder[];
  preselected: string;
  onDone: (text: string, hash?: string) => void;
}) {
  // Only batches I hold that are Genuine (not recalled, not expired) and without a pending transfer.
  const mine = batches.filter((d) => sameAddress(d.batch?.currentOwner, me) && d.status === "GENUINE" && !d.pending);
  const [batchId, setBatchId] = useState(() => mine.find((d) => sameAddress(d.batchId, preselected))?.batchId ?? "");
  const [to, setTo] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const allowed = allowedReceivers(roles);
  const receivers = useMemo(() => {
    const byAddress = new Map<string, RoleLabel[]>();
    holders.forEach((h) => byAddress.set(h.address.toLowerCase(), [...(byAddress.get(h.address.toLowerCase()) ?? []), h.role]));
    return [...byAddress.entries()]
      .filter(([a]) => !sameAddress(a, me))
      .map(([a, r]) => ({ address: holders.find((h) => sameAddress(h.address, a))!.address, roles: r, ok: r.some((x) => allowed.includes(x)) }))
      .filter((r) => r.ok || (showAll && !r.roles.includes("Regulator")))
      .sort((x, y) => Number(y.ok) - Number(x.ok) || name(x.address).localeCompare(name(y.address)));
  }, [holders, me, allowed, showAll]);

  const batch = mine.find((d) => d.batchId === batchId);
  const receiver = receivers.find((r) => sameAddress(r.address, to));
  const blockedPre = preselected && !batch && batches.find((d) => sameAddress(d.batchId, preselected));

  function submit(e: FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (batch && receiver) setConfirming(true);
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <form onSubmit={submit} noValidate className="rounded-3xl border border-line bg-white p-5 sm:p-7">
        {roles.includes("Pharmacy") && !allowed.length && (
          <p className="mb-5 flex gap-2 rounded-xl bg-warn-bg px-3.5 py-3 text-[14px] text-ink-soft">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
            A pharmacy is the last owner on the chain: the contract refuses transfers from a pharmacy. You can still try (tick the box below) to see the refusal.
          </p>
        )}
        {blockedPre && (
          <p className="mb-5 flex gap-2 rounded-xl bg-warn-bg px-3.5 py-3 text-[14px] text-ink-soft">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
            {blockedPre.batch!.batchNumber} cannot be sent: {blockedPre.pending ? "a transfer is already pending" : blockedPre.status !== "GENUINE" ? `it is ${blockedPre.status.toLowerCase()}` : "you do not hold it"}.
          </p>
        )}
        <div className="space-y-5">
          <Field label="Batch" hint="Genuine batches you hold, with no pending transfer" error={showErrors && !batch ? "Choose a batch." : ""}>
            <select className="field" value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">{mine.length ? "Choose a batch…" : "No batch can be sent right now"}</option>
              {mine.map((d) => (
                <option key={d.batchId} value={d.batchId}>
                  {d.batch!.batchNumber} · {d.batch!.drugName}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Receiver"
            hint={allowed.length ? `Allowed: ${allowed.join(" or ")}` : "No allowed receiver"}
            error={showErrors && !receiver ? "Choose the receiver." : ""}
          >
            <select className="field" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Choose an organisation…</option>
              {receivers.map((r) => (
                <option key={r.address} value={r.address}>
                  {name(r.address)} · {r.roles.join(", ")}
                  {r.ok ? "" : " · not allowed"}
                </option>
              ))}
            </select>
          </Field>
          <label className="flex items-center gap-2 text-[13.5px] text-muted">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="size-4 accent-[var(--color-leaf)]" />
            Show organisations outside the allowed directions (the contract will refuse them)
          </label>
        </div>
        <div className="mt-7 flex justify-end border-t border-line pt-6">
          <Button type="submit" size="lg">
            Review transfer <ArrowRight className="size-4" />
          </Button>
        </div>
      </form>

      <aside className="rounded-3xl border border-line bg-canvas p-5 text-[14px] text-ink-soft">
        <p className="font-medium text-ink">How a handover works</p>
        <ol className="mt-3 space-y-2.5">
          {[
            "You start the transfer: initiateTransfer(batchId, receiver). You still own the batch.",
            "The receiver checks the goods and accepts: acceptTransfer(batchId). Ownership changes only now.",
            "Until then you can cancel it. Recalled or expired batches cannot move.",
          ].map((s, i) => (
            <li key={s} className="flex gap-3">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-white font-mono text-[11px] ring-1 ring-line">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
        <p className="mt-4 text-[13px] text-muted">Allowed directions: Manufacturer → Distributor or Pharmacy, Distributor → Pharmacy.</p>
      </aside>

      <TxDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Start this transfer?"
        confirmLabel="Send transfer"
        pendingLabel="Sending…"
        run={(onSent) => initiateTransfer(batchId, to, onSent)}
        onDone={(hash) => {
          setConfirming(false);
          onDone(`Transfer of ${batch!.batch!.batchNumber} to ${name(to)} started. It completes when they accept it.`, hash);
        }}
      >
        {batch && (
          <dl className="mt-5 space-y-2.5 rounded-2xl bg-canvas p-4 text-[14.5px]">
            <Summary k="Medicine" v={batch.batch!.drugName} />
            <Summary k="Batch" v={<span className="font-mono">{batch.batch!.batchNumber}</span>} />
            <Summary k="To" v={name(to)} />
            <Summary k="Address" v={<span className="font-mono text-[13px]">{shortHex(to)}</span>} />
          </dl>
        )}
        {receiver && !receiver.ok && (
          <p className="mt-4 flex gap-2 text-[14px] text-warn">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" /> This direction is not allowed. The contract will refuse it.
          </p>
        )}
      </TxDialog>
    </div>
  );
}

function Pending({ kind, list, onDone }: { kind: "incoming" | "outgoing"; list: BatchDetails[]; onDone: (text: string, hash?: string) => void }) {
  const [action, setAction] = useState<BatchDetails>();
  if (!list.length)
    return <Empty title={kind === "incoming" ? "No incoming transfers" : "No outgoing transfers"} text={kind === "incoming" ? "Batches sent to you appear here until you accept them." : "Transfers you start appear here until the receiver accepts them."} />;

  return (
    <>
      <ul className="space-y-3">
        {list.map((d) => {
          const blocked = d.status !== "GENUINE";
          return (
            <li key={d.batchId} className="rounded-3xl border border-line bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[16.5px] font-semibold tracking-tight">{d.batch!.drugName}</p>
                    <BatchStatusChip status={d.status} />
                  </div>
                  <Link href={batchPath(d.batchId)} className="font-mono text-[13px] text-leaf hover:underline">
                    {d.batch!.batchNumber}
                  </Link>
                </div>
                {kind === "incoming" ? (
                  <Button size="sm" onClick={() => setAction(d)} disabled={blocked}>
                    <Check className="size-4" /> Accept
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => setAction(d)}>
                    <Undo2 className="size-4" /> Cancel transfer
                  </Button>
                )}
              </div>
              <dl className="mt-4 grid gap-2 text-[14px] sm:grid-cols-3">
                <div>
                  <dt className="text-faint">{kind === "incoming" ? "From" : "To"}</dt>
                  <dd>
                    <Address address={kind === "incoming" ? d.pending!.from : d.pending!.to} name={source.nameOf(kind === "incoming" ? d.pending!.from : d.pending!.to)} />
                  </dd>
                </div>
                <div>
                  <dt className="text-faint">Sent</dt>
                  <dd className="font-medium">{d.pending!.at ? formatDate(d.pending!.at) : "–"}</dd>
                </div>
                <div>
                  <dt className="text-faint">Expires</dt>
                  <dd className="font-medium">{formatDate(d.batch!.expiryDate)}</dd>
                </div>
              </dl>
              {kind === "incoming" && blocked && (
                <p className="mt-4 flex gap-2 rounded-xl bg-bad-bg px-3.5 py-3 text-[14px] text-bad">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                  This batch was {d.status === "RECALLED" ? "recalled" : "expired"} after it was sent. Do not accept it: the contract would refuse.
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <TxDialog
        open={!!action}
        onClose={() => setAction(undefined)}
        title={kind === "incoming" ? "Accept this batch?" : "Cancel this transfer?"}
        confirmLabel={kind === "incoming" ? "Accept transfer" : "Cancel transfer"}
        pendingLabel={kind === "incoming" ? "Accepting…" : "Cancelling…"}
        danger={kind === "outgoing"}
        run={(onSent) => (kind === "incoming" ? acceptTransfer : cancelTransfer)(action!.batchId, onSent)}
        onDone={(hash) => {
          const d = action!;
          setAction(undefined);
          onDone(kind === "incoming" ? `You now hold ${d.batch!.batchNumber}.` : `Transfer of ${d.batch!.batchNumber} cancelled. You still hold it.`, hash);
        }}
      >
        {action && (
          <>
            <dl className="mt-5 space-y-2.5 rounded-2xl bg-canvas p-4 text-[14.5px]">
              <Summary k="Medicine" v={action.batch!.drugName} />
              <Summary k="Batch" v={<span className="font-mono">{action.batch!.batchNumber}</span>} />
              <Summary k={kind === "incoming" ? "From" : "To"} v={name(kind === "incoming" ? action.pending!.from : action.pending!.to)} />
            </dl>
            <p className="mt-4 text-[14px] text-ink-soft">
              {kind === "incoming"
                ? "Accept only once the goods have arrived and you checked them. This is your signed delivery receipt."
                : "The receiver will no longer be able to accept it. You can start a new transfer afterwards."}
            </p>
          </>
        )}
      </TxDialog>
    </>
  );
}

const HISTORY_LABEL: Partial<Record<ActivityEvent["type"], string>> = {
  "transfer-started": "Transfer started",
  "transfer-accepted": "Transfer accepted",
  "transfer-cancelled": "Transfer cancelled",
};

function TransferHistory({ me, events, batches }: { me: string; events: ActivityEvent[]; batches: BatchDetails[] }) {
  const mine = events.filter((e) => HISTORY_LABEL[e.type] && e.actors.some((a) => sameAddress(a, me)));
  if (!mine.length) return <Empty icon={History} title="No transfers yet" text="Transfers you send or receive will be listed here." />;
  const batchOf = (id?: string) => batches.find((d) => sameAddress(d.batchId, id))?.batch;
  return (
    <div className="overflow-x-auto rounded-3xl border border-line bg-white">
      <table className="w-full min-w-[640px] text-left text-[14px]">
        <thead className="border-b border-line text-[12.5px] text-faint">
          <tr>
            <th className="px-5 py-3 font-medium">Date</th>
            <th className="px-5 py-3 font-medium">Event</th>
            <th className="px-5 py-3 font-medium">Batch</th>
            <th className="px-5 py-3 font-medium">Between</th>
            <th className="px-5 py-3 font-medium">Transaction</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {mine.map((e, i) => {
            const b = batchOf(e.batchId);
            const [a, z] = e.type === "transfer-accepted" ? [e.actors[1], e.actors[0]] : [e.actors[0], e.actors[1]];
            return (
              <tr key={i}>
                <td className="px-5 py-3 whitespace-nowrap">{e.at ? formatDate(e.at) : "–"}</td>
                <td className="px-5 py-3">{HISTORY_LABEL[e.type]}</td>
                <td className="px-5 py-3">
                  {e.batchId && (
                    <Link href={batchPath(e.batchId)} className="font-mono text-[13px] text-leaf hover:underline">
                      {b?.batchNumber ?? shortHex(e.batchId)}
                    </Link>
                  )}
                </td>
                <td className="px-5 py-3">
                  {name(a)}
                  {z && <> → {name(z)}</>}
                </td>
                <td className="px-5 py-3">{e.tx ? <TxLink hash={e.tx} label="" /> : <span className="text-faint">–</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

