import { keccak256, toUtf8Bytes } from "ethers";
import { Eye, Link2, Link2Off, Lock, RotateCcw, Server, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { BlockRing3D } from "../three/BlockRing3D";
import { Reveal, SectionHeading } from "./ui";

const EVENTS = [
  "BatchRegistered AMX-2611-04",
  "TransferAccepted → Atlas Distribution",
  "TransferAccepted → Pharmacie Centrale",
  "SerialSold B-001-000412",
];
const TAMPERED = "BatchRegistered FAKE-0000-00";
const GENESIS = "0x" + "0".repeat(64);
const hashOf = (prev: string, data: string) => keccak256(toUtf8Bytes(prev + data));

/** Original chain: each block stores the hash of the one before it. */
const ORIGINAL = EVENTS.reduce<{ data: string; prev: string; hash: string }[]>((acc, data) => {
  const prev = acc.at(-1)?.hash ?? GENESIS;
  return [...acc, { data, prev, hash: hashOf(prev, data) }];
}, []);

export function WhyBlockchain() {
  const [tampered, setTampered] = useState(false);

  const blocks = useMemo(
    () =>
      ORIGINAL.map((b, i) => {
        const data = tampered && i === 1 ? TAMPERED : b.data;
        const hash = hashOf(b.prev, data); // recomputed from what the block holds now
        const linkOk = i === 0 || b.prev === hashOf(ORIGINAL[i - 1].prev, tampered && i - 1 === 1 ? TAMPERED : ORIGINAL[i - 1].data);
        return { ...b, data, hash, linkOk, edited: tampered && i === 1 };
      }),
    [tampered],
  );

  return (
    <section id="why" className="relative overflow-hidden bg-ink py-20 text-white md:py-28">
      <div className="pointer-events-none absolute -right-40 -bottom-40 size-[520px] rounded-full bg-leaf/30 blur-[140px]" />
      <div className="container-page relative grid gap-12 lg:grid-cols-[5fr_7fr] lg:gap-16">
        <div>
          <Reveal>
            <SectionHeading
              dark
              eyebrow="03 · Why blockchain"
              title="Nobody can quietly rewrite the record."
              intro="A central database is one password away from a fake batch. On a blockchain, every record carries the hash of the one before it, and thousands of computers keep a copy."
            />
          </Reveal>
          <ul className="mt-10 space-y-5">
            {[
              { icon: Server, t: "No single point of failure", d: "No one operator to hack or bribe. The record lives on every node of the network." },
              { icon: Lock, t: "Tamper-evident", d: "Change one record and its hash changes, so the next block no longer points to it." },
              { icon: Eye, t: "Public and permanent", d: "Anyone can read it, with no wallet. Recalls reach everyone at the same moment." },
            ].map(({ icon: I, t, d }, i) => (
              <Reveal key={t} delay={i * 80}>
                <li className="flex gap-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/8 ring-1 ring-white/10">
                    <I className="size-[18px] text-lime" />
                  </span>
                  <div>
                    <p className="font-medium">{t}</p>
                    <p className="mt-1 text-[15px] leading-relaxed text-white/60">{d}</p>
                  </div>
                </li>
              </Reveal>
            ))}
          </ul>
          <div className="relative mt-6 hidden h-[300px] lg:block">
            <BlockRing3D tampered={tampered} className="absolute inset-0 size-full" />
          </div>
        </div>

        <Reveal delay={120}>
          <div className="rounded-3xl bg-white/[0.04] p-5 ring-1 ring-white/10 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[15px] font-medium">Try it: tamper with block 2</p>
              <button
                onClick={() => setTampered((t) => !t)}
                className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-[14px] font-medium transition-colors ${
                  tampered ? "bg-white/10 text-white hover:bg-white/15" : "bg-lime text-ink hover:bg-[#b2ee92]"
                }`}
              >
                {tampered ? <RotateCcw className="size-4" /> : <ShieldAlert className="size-4" />}
                {tampered ? "Restore the record" : "Insert a fake batch"}
              </button>
            </div>

            <ol className="mt-6 space-y-2">
              {blocks.map((b, i) => (
                <li key={i}>
                  {i > 0 && (
                    <div className={`flex items-center gap-2 py-1.5 pl-5 font-mono text-[11.5px] ${b.linkOk ? "text-white/35" : "text-[#ff9f8f]"}`}>
                      {b.linkOk ? <Link2 className="size-3.5" /> : <Link2Off className="size-3.5" />}
                      {b.linkOk ? "prev hash matches" : "prev hash no longer matches: chain broken"}
                    </div>
                  )}
                  <div
                    className={`rounded-2xl p-4 ring-1 transition-colors ${
                      b.edited ? "bg-[#ff9f8f]/10 ring-[#ff9f8f]/50" : !b.linkOk ? "bg-white/[0.03] ring-[#ff9f8f]/30" : "bg-white/[0.06] ring-white/10"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-[11.5px] text-white/45">BLOCK #{1024 + i}</span>
                      {b.edited && <span className="rounded-full bg-[#ff9f8f]/20 px-2 py-0.5 text-[11px] font-medium text-[#ffb4a7]">edited</span>}
                    </div>
                    <p className={`mt-1.5 text-[14.5px] font-medium ${b.edited ? "text-[#ffb4a7]" : ""}`}>{b.data}</p>
                    <p className="mt-2 truncate font-mono text-[11.5px] text-white/40">
                      prev {b.prev.slice(0, 14)}… · hash <span className={b.edited ? "text-[#ffb4a7]" : "text-lime/80"}>{b.hash.slice(0, 14)}…</span>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-5 text-[13.5px] text-white/55">
              {tampered
                ? "The edited block now has a different hash, so every block after it is visibly broken. Every node would reject this copy."
                : "Hashes here are real keccak256 values, computed in your browser."}
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
