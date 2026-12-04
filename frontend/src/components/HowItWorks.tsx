import { Factory, ScanSearch, Store, Truck } from "lucide-react";
import { Reveal, SectionHeading } from "./ui";

const STEPS = [
  {
    icon: Factory,
    who: "Manufacturer",
    title: "Register the batch",
    text: "The manufacturer registers the batch and publishes one Merkle root that covers the serial of every box.",
    code: ["registry.registerBatch(", '  "AMX-2611-04", "Amoxicillin 500 mg",', "  mfgDate, expDate)", "serials.setSerialsRoot(batchId, root)"],
  },
  {
    icon: Truck,
    who: "Distributor",
    title: "Move custody",
    text: "The whole batch moves in two steps: the owner sends it, the receiver accepts it. Nothing moves without both.",
    code: ["custody.initiateTransfer(batchId, to)", "// receiving wallet", "custody.acceptTransfer(batchId)"],
  },
  {
    icon: Store,
    who: "Pharmacy",
    title: "Mark each box sold",
    text: "The pharmacy marks a box as sold when a patient takes it. A box seen again after that is a cloned box.",
    code: ["serials.markSold(", '  batchId, "B-001-000412", proof)', "→ SerialSold(batchId, leaf)"],
  },
  {
    icon: ScanSearch,
    who: "Anyone",
    title: "Verify",
    text: "Patients, pharmacists and inspectors check the batch and the box. No wallet, no account, no app to install.",
    code: ["registry.verifyBatch(batchId)", "→ 1 Genuine", "serials.verifySerial(batchId, serial, proof)"],
  },
];

export function HowItWorks() {
  return (
    <section id="how" className="py-20 md:py-28">
      <div className="container-page">
        <Reveal>
          <SectionHeading eyebrow="02 · How it works" title="Four steps, from factory to patient." intro="Every step is a transaction signed by the organisation that did it. Nobody can skip one or fake one." />
        </Reveal>

        <ol className="mt-14 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map((s, i) => (
            <Reveal key={s.title} delay={i * 80} className="h-full">
              <li className="group flex h-full flex-col rounded-3xl border border-line bg-white p-6 transition-shadow hover:shadow-[0_24px_48px_-28px_rgba(11,31,21,.35)]">
                <div className="flex items-center justify-between">
                  <span className="flex size-11 items-center justify-center rounded-2xl bg-mint transition-colors group-hover:bg-lime">
                    <s.icon className="size-5 text-ink" />
                  </span>
                  <span className="font-mono text-[13px] text-faint">0{i + 1}</span>
                </div>
                <p className="mt-6 text-[13px] font-medium text-leaf">{s.who}</p>
                <h3 className="mt-1 text-[20px] font-semibold tracking-tight">{s.title}</h3>
                <p className="mt-2 flex-1 text-[15px] leading-relaxed text-muted">{s.text}</p>
                <pre className="mt-6 rounded-xl bg-canvas px-3.5 py-3 font-mono text-[11.5px] leading-relaxed break-all whitespace-pre-wrap text-ink-soft">
                  {s.code.map((l) => (
                    <div key={l} className={l.startsWith("→") || l.startsWith("//") ? "text-leaf" : ""}>
                      {l}
                    </div>
                  ))}
                </pre>
              </li>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}
