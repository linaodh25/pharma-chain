import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { shortHex } from "../lib/batch";
import type { Tone } from "../lib/verdict";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 font-semibold tracking-tight ${className}`}>
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="9" fill="#0b1f15" />
        <g transform="rotate(-35 16 16)">
          <rect x="6" y="11.5" width="20" height="9" rx="4.5" fill="#0b1f15" stroke="#c4f5a8" strokeWidth="1.6" />
          <path d="M16 11.5h5.5a4.5 4.5 0 0 1 0 9H16z" fill="#c4f5a8" />
        </g>
      </svg>
      <span className="text-[17px]">PharmaChain</span>
    </span>
  );
}

type Variant = "primary" | "secondary" | "ghost" | "lime";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-white hover:bg-ink-soft shadow-[0_1px_0_rgba(255,255,255,.08)_inset,0_8px_24px_-12px_rgba(11,31,21,.6)]",
  secondary: "bg-white text-ink border border-line hover:border-[#c9d6c6] hover:bg-canvas",
  ghost: "text-ink hover:bg-ink/5",
  lime: "bg-lime text-ink hover:bg-[#b2ee92]",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "h-9 px-3.5 text-sm", md: "h-11 px-5 text-[15px]", lg: "h-12 px-6 text-[15px]" };
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${sizes[size]} ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export const TONE_STYLES: Record<Tone, { text: string; bg: string; dot: string; ring: string }> = {
  genuine: { text: "text-ok", bg: "bg-ok-bg", dot: "bg-ok", ring: "ring-ok/20" },
  recalled: { text: "text-bad", bg: "bg-bad-bg", dot: "bg-bad", ring: "ring-bad/20" },
  expired: { text: "text-warn", bg: "bg-warn-bg", dot: "bg-warn", ring: "ring-warn/25" },
  notfound: { text: "text-none", bg: "bg-none-bg", dot: "bg-none", ring: "ring-none/20" },
  neutral: { text: "text-muted", bg: "bg-mint", dot: "bg-faint", ring: "ring-line" },
};

/** Always shows the word, not only the colour. */
export function StatusChip({ tone, children }: { tone: Tone; children: ReactNode }) {
  const t = TONE_STYLES[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ring-1 ${t.bg} ${t.text} ${t.ring}`}>
      <span className={`size-1.5 rounded-full ${t.dot}`} />
      {children}
    </span>
  );
}

/** Organisation name + short address + copy button. Never a raw address alone. */
export function Address({ address, name, className = "" }: { address: string; name?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className={`inline-flex min-w-0 flex-wrap items-center gap-x-1.5 ${className}`}>
      {name && <span className="font-medium">{name}</span>}
      <span className="font-mono text-[12.5px] text-muted">{shortHex(address)}</span>
      <button
        type="button"
        aria-label="Copy address"
        className="rounded p-0.5 text-faint transition-colors hover:text-ink"
        onClick={() => {
          void navigator.clipboard?.writeText(address);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
    </span>
  );
}

/** Fades content in once when it scrolls into view. */
export function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`${shown ? "animate-fade-up" : "opacity-0"} ${className}`} style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

export function SectionHeading({ eyebrow, title, intro, center = false, dark = false }: { eyebrow: string; title: ReactNode; intro?: ReactNode; center?: boolean; dark?: boolean }) {
  return (
    <div className={`max-w-2xl ${center ? "mx-auto text-center" : ""}`}>
      <p className={`eyebrow ${dark ? "!text-lime" : ""}`}>{eyebrow}</p>
      <h2 className={`mt-3 text-[32px] leading-[1.08] font-semibold tracking-[-0.03em] text-balance md:text-[44px] ${dark ? "text-white" : ""}`}>{title}</h2>
      {intro && <p className={`mt-4 text-[17px] leading-relaxed text-pretty ${dark ? "text-white/70" : "text-muted"}`}>{intro}</p>}
    </div>
  );
}
