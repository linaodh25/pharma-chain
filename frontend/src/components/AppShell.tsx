import {
  Activity,
  Ban,
  Boxes,
  Cpu,
  Factory,
  Landmark,
  LayoutDashboard,
  PackagePlus,
  ScanLine,
  ShoppingBag,
  Store,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { shortHex } from "../lib/batch";
import { sameAddress, type Identity } from "../lib/identity";
import { Link, REGISTER_PATH, RECALLS_PATH, useDataVersion, usePath } from "../lib/router";
import { source } from "../lib/source";
import type { RoleLabel } from "../lib/types";

export const ROLE_ICON: Record<RoleLabel, LucideIcon> = { Regulator: Landmark, Manufacturer: Factory, Distributor: Truck, Pharmacy: Store };

interface Item {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Roles that see the item; undefined = everyone. */
  roles?: RoleLabel[];
  badge?: "incoming";
}

/** Sidebar of the application area (Website spec, section 1): a page the user cannot use is not shown. */
const ITEMS: Item[] = [
  { href: "/app", label: "Dashboard", icon: LayoutDashboard },
  { href: "/#verify", label: "Verify medicine", icon: ScanLine },
  { href: "/app/batches", label: "Batches", icon: Boxes },
  { href: REGISTER_PATH, label: "Register batch", icon: PackagePlus, roles: ["Manufacturer"] },
  { href: "/app/transfers", label: "Transfers", icon: Truck, roles: ["Manufacturer", "Distributor", "Pharmacy"], badge: "incoming" },
  { href: "/app/dispense", label: "Dispense", icon: ShoppingBag, roles: ["Pharmacy"] },
  { href: RECALLS_PATH, label: "Recalls", icon: Ban, roles: ["Regulator", "Manufacturer"] },
  { href: "/app/users", label: "Users & roles", icon: Users, roles: ["Regulator"] },
  { href: "/app/system", label: "System", icon: Cpu, roles: ["Regulator"] },
  { href: "/app/activity", label: "Activity log", icon: Activity },
];

export function RoleBadge({ role }: { role: RoleLabel }) {
  const Icon = ROLE_ICON[role];
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-mint px-2 py-0.5 text-[11.5px] font-semibold text-leaf">
      <Icon className="size-3" /> {role}
    </span>
  );
}

/** Pending transfers addressed to me: the main thing a distributor or pharmacy must act on. */
function useIncomingCount(me?: string) {
  const [count, setCount] = useState(0);
  const version = useDataVersion();
  const path = usePath();
  useEffect(() => {
    if (!me) return setCount(0);
    let live = true;
    source
      .listBatches()
      .then((all) => live && setCount(all.filter((d) => sameAddress(d.pending?.to, me)).length))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [me, version, path]);
  return count;
}

export function AppShell({ identity, children }: { identity: Identity; children: ReactNode }) {
  const path = usePath();
  const incoming = useIncomingCount(identity.ready ? identity.address : undefined);
  const items = ITEMS.filter((i) => !i.roles || i.roles.some((r) => identity.roles.includes(r)));
  const active = (href: string) => (href === "/app" ? path.replace(/\/$/, "") === "/app" : path.startsWith(href) && !(href === "/app/batches" && path.startsWith(REGISTER_PATH)));

  return (
    <main className="min-h-[80vh] pt-20 pb-20 md:pt-24">
      <div className="container-page grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-10">
        <aside className="lg:sticky lg:top-24 lg:self-start" aria-label="Workspace">
          {identity.address && (
            <div className="hidden rounded-2xl border border-line bg-white p-4 lg:block">
              <p className="truncate text-[15px] font-semibold">{identity.name ?? "Unknown organisation"}</p>
              <p className="font-mono text-[12px] text-muted">{shortHex(identity.address)}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {identity.roles.length ? identity.roles.map((r) => <RoleBadge key={r} role={r} />) : <span className="text-[12.5px] text-faint">No role</span>}
              </div>
            </div>
          )}
          <nav className="-mx-5 flex gap-1 overflow-x-auto px-5 pb-1 lg:mx-0 lg:mt-4 lg:flex-col lg:overflow-visible lg:px-0" aria-label="Application pages">
            {items.map((i) => {
              const on = active(i.href);
              return (
                <Link
                  key={i.href}
                  href={i.href}
                  aria-current={on ? "page" : undefined}
                  className={`flex shrink-0 items-center gap-2.5 rounded-full px-3.5 py-2 text-[14px] whitespace-nowrap transition-colors lg:rounded-xl ${
                    on ? "bg-ink text-white" : "border border-line bg-white text-ink-soft hover:bg-mint lg:border-transparent lg:bg-transparent"
                  }`}
                >
                  <i.icon className={`size-4 ${on ? "text-lime" : "text-leaf"}`} />
                  {i.label}
                  {i.badge === "incoming" && incoming > 0 && (
                    <span className={`ml-auto rounded-full px-1.5 text-[11.5px] font-semibold ${on ? "bg-lime text-ink" : "bg-bad text-white"}`} aria-label={`${incoming} incoming`}>
                      {incoming}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </main>
  );
}
