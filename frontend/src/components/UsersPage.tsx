import { AlertTriangle, ShieldAlert, UserMinus, UserPlus, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { grantRole, revokeRole } from "../lib/actions";
import { formatDate, normalizeAddress } from "../lib/batch";
import { sameAddress } from "../lib/identity";
import { source } from "../lib/source";
import type { RoleHolder, RoleLabel } from "../lib/types";
import { RoleBadge } from "./AppShell";
import { Address, Button } from "./ui";
import { DemoBanner, DoneNotice, Empty, Field, LoadError, Panel, Skeleton, Summary, TxDialog, usePageTitle, useLoad, walletGate, WorkspaceHeader, type WalletApi } from "./workspace";

const ROLES: RoleLabel[] = ["Manufacturer", "Distributor", "Pharmacy", "Regulator"];

export function UsersPage({ wallet, onConnect, me }: { wallet: WalletApi; onConnect: () => void; me?: string }) {
  usePageTitle("Users & roles");
  const gate = walletGate(wallet, onConnect, "REGULATOR", "Roles are granted by the regulator's wallet.");
  return (
    <div>
      <WorkspaceHeader
        eyebrow="Regulator"
        title="Users & roles"
        intro="Register organisations and give them their role. Nobody can register themselves: every role on PharmaChain comes from here."
      />
      <DemoBanner>No real transaction is sent. A new organisation appears in the account menu, so you can act as it.</DemoBanner>
      {gate ?? <Directory me={me!} />}
    </div>
  );
}

interface Row {
  address: string;
  name?: string;
  city?: string;
  roles: RoleHolder[];
}

function Directory({ me }: { me: string }) {
  const holders = useLoad(() => source.roleHolders());
  const [revoke, setRevoke] = useState<RoleHolder>();
  const [done, setDone] = useState<{ text: string; hash?: string }>();

  const list = Array.isArray(holders) ? holders : [];
  const dir = source.directory();
  const rows: Row[] = [];
  for (const h of list) {
    let row = rows.find((r) => sameAddress(r.address, h.address));
    if (!row) {
      const o = dir.find((d) => sameAddress(d.address, h.address));
      row = { address: h.address, name: o?.name, city: o?.city, roles: [] };
      rows.push(row);
    }
    row.roles.push(h);
  }
  rows.sort((a, b) => (a.name ?? "~").localeCompare(b.name ?? "~"));

  return (
    <div className="mt-8 space-y-6">
      {done && <DoneNotice text={done.text} hash={done.hash} onClose={() => setDone(undefined)} />}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
        <Panel title="Organisation directory" subtitle="Current role holders, rebuilt from RoleGranted and RoleRevoked events.">
          {holders === "error" ? (
            <LoadError />
          ) : !holders ? (
            <Skeleton className="h-64" />
          ) : rows.length === 0 ? (
            <Empty icon={Users} title="No organisation yet" />
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((r) => (
                <li key={r.address} className="py-3.5 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold">{r.name ?? "Unnamed organisation"}</p>
                      <Address address={r.address} />
                      {r.city && <p className="text-[13px] text-muted">{r.city}</p>}
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      {r.roles.map((h) => (
                        <div key={h.role} className="flex items-center gap-2">
                          {h.at && <span className="text-[12px] text-faint">since {formatDate(h.at)}</span>}
                          <RoleBadge role={h.role} />
                          <button
                            onClick={() => setRevoke(h)}
                            className="rounded-full p-1 text-faint hover:bg-bad-bg hover:text-bad disabled:opacity-30"
                            aria-label={`Revoke ${h.role} from ${r.name ?? r.address}`}
                            disabled={sameAddress(h.address, me) && h.role === "Regulator"}
                            title={sameAddress(h.address, me) && h.role === "Regulator" ? "You cannot revoke your own regulator role here" : "Revoke"}
                          >
                            <UserMinus className="size-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <GrantForm holders={list} onDone={(text, hash) => setDone({ text, hash })} />
      </div>

      <TxDialog
        open={!!revoke}
        onClose={() => setRevoke(undefined)}
        title="Revoke this role?"
        confirmLabel="Revoke role"
        pendingLabel="Revoking…"
        danger
        run={(onSent) => revokeRole(revoke!.role, revoke!.address, onSent)}
        onDone={(hash) => {
          const h = revoke!;
          setRevoke(undefined);
          setDone({ text: `${source.nameOf(h.address) ?? h.address} is no longer ${h.role.toLowerCase()}.`, hash });
        }}
      >
        {revoke && (
          <>
            <dl className="mt-5 space-y-2.5 rounded-2xl bg-canvas p-4 text-[14.5px]">
              <Summary k="Organisation" v={source.nameOf(revoke.address) ?? "Unnamed"} />
              <Summary k="Role" v={revoke.role} />
            </dl>
            <p className="mt-4 text-[14px] text-ink-soft">This wallet will immediately lose the right to do {revoke.role.toLowerCase()} actions. Batches it holds stay with it.</p>
          </>
        )}
      </TxDialog>
    </div>
  );
}

function GrantForm({ holders, onDone }: { holders: RoleHolder[]; onDone: (text: string, hash?: string) => void }) {
  const [address, setAddress] = useState("");
  const [role, setRole] = useState<RoleLabel>("Manufacturer");
  const [orgName, setOrgName] = useState("");
  const [city, setCity] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [understood, setUnderstood] = useState(false);

  const checksummed = normalizeAddress(address);
  const already = checksummed && holders.some((h) => sameAddress(h.address, checksummed) && h.role === role);
  const known = checksummed && source.nameOf(checksummed);
  const errors = {
    address: !address.trim() ? "Enter the wallet address." : !checksummed ? "Not a valid address (check the letters and the checksum)." : "",
    name: !orgName.trim() && !known ? "Enter the organisation name." : "",
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (!errors.address && !errors.name) {
      setUnderstood(false);
      setConfirming(true);
    }
  }

  return (
    <Panel title="Grant a role" subtitle="Sends grantRole(role, address) on BatchRegistry, then saves the name in the directory.">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Wallet address" error={showErrors ? errors.address : ""} hint={known ? `Known: ${known}` : undefined} hintTone={known ? "ok" : undefined}>
          <input className="field font-mono text-[13.5px]" placeholder="0x…" value={address} onChange={(e) => setAddress(e.target.value)} spellCheck={false} autoComplete="off" />
        </Field>
        <Field label="Role">
          <select className="field" value={role} onChange={(e) => setRole(e.target.value as RoleLabel)}>
            {ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        {already && (
          <p className="flex gap-2 rounded-xl bg-warn-bg px-3.5 py-3 text-[13.5px] text-ink-soft">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" /> This address already has the {role} role.
          </p>
        )}
        <Field label="Organisation name" error={showErrors ? errors.name : ""} hint={known ? "Optional: keeps the current name" : undefined}>
          <input className="field" placeholder="e.g. Pharmacie El Amel" value={orgName} onChange={(e) => setOrgName(e.target.value)} maxLength={80} />
        </Field>
        <Field label="City" hint="Optional">
          <input className="field" value={city} onChange={(e) => setCity(e.target.value)} maxLength={60} />
        </Field>
        <Button type="submit" className="w-full" disabled={!!already}>
          <UserPlus className="size-4" /> Review
        </Button>
      </form>

      <TxDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={`Grant the ${role} role?`}
        confirmLabel="Grant role"
        pendingLabel="Granting…"
        disabled={role === "Regulator" && !understood}
        run={(onSent) => grantRole(role, checksummed!, { name: orgName.trim() || known || "", city: city.trim() || undefined }, onSent)}
        onDone={(hash) => {
          setConfirming(false);
          onDone(`${orgName.trim() || known} is now ${role.toLowerCase()}.`, hash);
          setAddress("");
          setOrgName("");
          setCity("");
          setShowErrors(false);
        }}
      >
        <dl className="mt-5 space-y-2.5 rounded-2xl bg-canvas p-4 text-[14.5px]">
          <Summary k="Organisation" v={orgName.trim() || known} />
          <Summary k="Address" v={<span className="font-mono text-[12.5px] break-all">{checksummed}</span>} />
          <Summary k="Role" v={role} />
        </dl>
        {role === "Regulator" && (
          <div className="mt-4 rounded-2xl bg-bad-bg p-4 text-[14px] text-bad">
            <p className="flex gap-2 font-medium">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" /> A regulator can grant and revoke every role, recall any batch and change the system modules.
            </p>
            <label className="mt-3 flex items-center gap-2 text-ink-soft">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="size-4 accent-[var(--color-bad)]" />
              I understand and trust this organisation
            </label>
          </div>
        )}
      </TxDialog>
    </Panel>
  );
}
