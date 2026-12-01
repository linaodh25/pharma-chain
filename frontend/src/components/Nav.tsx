import { Menu, Wallet, X } from "lucide-react";
import { useEffect, useState } from "react";
import { shortHex } from "../lib/batch";
import { Link, usePath } from "../lib/router";
import { Button, Logo } from "./ui";

const LINKS = [
  { href: "/#verify", label: "Verify medicine" },
  { href: "/#how", label: "How it works" },
  { href: "/#why", label: "Why blockchain" },
  { href: "/#roles", label: "Roles" },
];

export function Nav({ onConnect, address }: { onConnect: () => void; address?: string }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const path = usePath();
  useEffect(() => setOpen(false), [path]); // close the phone menu when the page changes

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        scrolled || open ? "border-b border-line/80 bg-canvas/80 backdrop-blur-xl" : "border-b border-transparent"
      }`}
    >
      <nav className="container-page flex h-16 items-center justify-between gap-6" aria-label="Main">
        <Link href="/" aria-label="PharmaChain home">
          <Logo />
        </Link>

        <div className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-full px-3.5 py-2 text-[14.5px] text-ink-soft transition-colors hover:bg-ink/5 hover:text-ink">
              {l.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:block">
            <Button size="sm" onClick={onConnect}>
              <Wallet className="size-4" />
              {address ? <span className="font-mono text-[13px]">{shortHex(address)}</span> : "Connect wallet"}
            </Button>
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
        <div className="container-page pb-5 md:hidden">
          <div className="flex flex-col gap-1 border-t border-line pt-3">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-[16px] hover:bg-ink/5">
                {l.label}
              </Link>
            ))}
            <Button
              className="mt-2 w-full"
              onClick={() => {
                setOpen(false);
                onConnect();
              }}
            >
              <Wallet className="size-4" /> {address ? shortHex(address) : "Connect wallet"}
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}
