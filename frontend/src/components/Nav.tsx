import { ArrowRight, Check, ChevronDown, FlaskConical, LogOut, Menu, RotateCcw, Wallet, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { isDemo } from "../lib/actions";
import { shortHex } from "../lib/batch";
import { networkName } from "../lib/chain";
import { demoActors, resetDemo, setDemoActor } from "../lib/demo";
import { sameAddress, type Identity } from "../lib/identity";
import { Link, usePath } from "../lib/router";
import type { WalletApi } from "./workspace";
import { RoleBadge } from "./AppShell";
import { Address, Button, Logo } from "./ui";

const LINKS = [
  { href: "/#verify", label: "Verify medicine" },
  { href: "/#how", label: "How it works" },
  { href: "/#why", label: "Why blockchain" },
  { href: "/#roles", label: "Roles" },
];

export function Nav({ onConnect, identity, wallet }: { onConnect: () => void; identity: Identity; wallet: WalletApi }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const path = usePath();
  const inApp = path.startsWith("/app");
  useEffect(() => setOpen(false), [path]); // close the phone menu when the page changes

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const links = identity.roles.length ? [...LINKS.slice(0, 1), { href: "/app", label: "Workspace" }, ...LINKS.slice(1)] : LINKS;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        scrolled || open || inApp ? "border-b border-line/80 bg-canvas/80 backdrop-blur-xl" : "border-b border-transparent"
      }`}
    >
      <nav className="container-page flex h-16 items-center justify-between gap-6" aria-label="Main">
        <Link href="/" aria-label="PharmaChain home">
          <Logo />
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`rounded-full px-3.5 py-2 text-[14.5px] transition-colors hover:bg-ink/5 hover:text-ink ${l.href === "/app" && inApp ? "bg-ink/5 text-ink" : "text-ink-soft"}`}
            >
              {l.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:block">
            <AccountMenu identity={identity} wallet={wallet} onConnect={onConnect} />
          </span>
          <button
            className="inline-flex size-10 items-center justify-center rounded-full hover:bg-ink/5 md:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="container-page max-h-[calc(100vh-4rem)] overflow-y-auto pb-5 md:hidden">
          <div className="flex flex-col gap-1 border-t border-line pt-3">
            {links.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-[16px] hover:bg-ink/5">
                {l.label}
              </Link>
            ))}
            <div className="mt-2 rounded-2xl border border-line bg-white p-3 sm:hidden">
              <AccountPanel identity={identity} wallet={wallet} onConnect={onConnect} onDone={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

/**
 * Account menu (replaces a Settings page, Website spec section 1): address, organisation, roles,
 * network and Disconnect. In demo mode it also switches the organisation the demo acts as.
 */
function AccountMenu({ identity, wallet, onConnect }: { identity: Identity; wallet: WalletApi; onConnect: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const path = usePath();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!isDemo && !identity.address)
    return (
      <Button size="sm" onClick={onConnect}>
        <Wallet className="size-4" /> Connect wallet
      </Button>
    );

  return (
    <div className="relative" ref={ref}>
      <Button size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
        {isDemo ? <FlaskConical className="size-4 text-lime" /> : <Wallet className="size-4" />}
        <span className="max-w-40 truncate">{identity.name ?? shortHex(identity.address!)}</span>
        <ChevronDown className="size-3.5 opacity-70" />
      </Button>
      {open && (
        <div className="absolute right-0 mt-2 w-80 animate-fade-up rounded-2xl border border-line bg-white p-4 shadow-2xl [animation-duration:.2s]" role="menu">
          <AccountPanel identity={identity} wallet={wallet} onConnect={onConnect} onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

function AccountPanel({ identity, wallet, onConnect, onDone }: { identity: Identity; wallet: WalletApi; onConnect: () => void; onDone: () => void }) {
  if (!isDemo && !identity.address)
    return (
      <Button className="w-full" onClick={() => (onDone(), onConnect())}>
        <Wallet className="size-4" /> Connect wallet
      </Button>
    );

  return (
    <div className="text-[14px]">
      <p className="text-[12.5px] text-faint">{isDemo ? "Demo mode · acting as" : "Connected"}</p>
      <p className="mt-0.5 text-[16px] font-semibold">{identity.name ?? "Unknown organisation"}</p>
      <Address address={identity.address!} className="mt-0.5" />
      <div className="mt-2 flex flex-wrap gap-1">
        {identity.roles.length ? identity.roles.map((r) => <RoleBadge key={r} role={r} />) : <span className="text-[13px] text-muted">This wallet has no role.</span>}
      </div>
      {!isDemo && <p className="mt-2 font-mono text-[12px] text-faint">Network · {wallet.state.chainId ? networkName(wallet.state.chainId) : "–"}</p>}

      {identity.roles.length > 0 && (
        <Link href="/app" onClick={onDone} className="mt-3 flex items-center justify-between rounded-xl bg-canvas px-3 py-2.5 font-medium hover:bg-mint">
          Open workspace <ArrowRight className="size-4" />
        </Link>
      )}

      {isDemo ? (
        <>
          <p className="mt-4 text-[12.5px] font-medium text-faint">Act as</p>
          <ul className="mt-1.5 max-h-64 space-y-0.5 overflow-y-auto">
            {demoActors().map((a) => {
              const on = sameAddress(a.address, identity.address);
              return (
                <li key={a.address}>
                  <button
                    onClick={() => (on ? onDone() : setDemoActor(a.address))}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-canvas ${on ? "bg-mint" : ""}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{a.name}</span>
                      <span className="block text-[12px] text-muted">{a.roles.join(", ")}</span>
                    </span>
                    {on && <Check className="size-4 shrink-0 text-leaf" />}
                  </button>
                </li>
              );
            })}
          </ul>
          <button onClick={resetDemo} className="mt-3 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
            <RotateCcw className="size-3.5" /> Reset demo data
          </button>
        </>
      ) : (
        <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
          <button onClick={() => (onDone(), onConnect())} className="text-[13px] text-muted hover:text-ink">
            Wallet details
          </button>
          <button onClick={() => (wallet.disconnect(), onDone())} className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
            <LogOut className="size-3.5" /> Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
