import { Factory, Landmark, Store, Truck } from "lucide-react";
import { Reveal, SectionHeading } from "./ui";

const ROLES = [
  { icon: Landmark, name: "Regulator", fn: "grantRole", line: "Gives organisations their role, can recall any batch, and is the only one who can lift a recall." },
  { icon: Factory, name: "Manufacturer", fn: "registerBatch", line: "Registers its batches, publishes the serial numbers of every box, and recalls its own batches." },
  { icon: Truck, name: "Distributor", fn: "acceptTransfer", line: "Receives batches from manufacturers and sends them on to pharmacies." },
  { icon: Store, name: "Pharmacy", fn: "markSold", line: "Receives stock and marks each box as sold to a patient. The last owner on the chain." },
];

export function Roles() {
  return (
    <section id="roles" className="py-20 md:py-28">
      <div className="container-page">
        <Reveal>
          <SectionHeading
            eyebrow="04 · Roles"
            title="Four roles. One public record."
            intro="Only wallets the regulator has approved can register, move, sell or recall batches. Nobody can give themselves a role, and patients never need a wallet."
          />
        </Reveal>
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ROLES.map((r, i) => (
            <Reveal key={r.name} delay={i * 70} className="h-full">
              <div className={`flex h-full flex-col rounded-3xl p-6 ${i === 0 ? "bg-ink text-white" : "border border-line bg-white"}`}>
                <span className={`flex size-11 items-center justify-center rounded-2xl ${i === 0 ? "bg-lime text-ink" : "bg-mint"}`}>
                  <r.icon className="size-5" />
                </span>
                <h3 className="mt-8 text-[20px] font-semibold tracking-tight">{r.name}</h3>
                <p className={`mt-2 flex-1 text-[15px] leading-relaxed ${i === 0 ? "text-white/65" : "text-muted"}`}>{r.line}</p>
                <code className={`mt-6 self-start rounded-lg px-2.5 py-1 font-mono text-[12px] ${i === 0 ? "bg-white/10 text-lime" : "bg-canvas text-leaf"}`}>{r.fn}()</code>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
