import type { VerifyOutcome } from "./types";

export type Tone = "genuine" | "recalled" | "expired" | "notfound" | "neutral";

export interface Verdict {
  tone: Tone;
  label: string;
  title: string;
  advice: string;
}

/**
 * Display rules from the Frontend Brief, section 6, evaluated top to bottom.
 * Recalled always wins and must be the most visible result.
 */
export function verdictFor(o: VerifyOutcome): Verdict {
  if (o.status === "RECALLED")
    return {
      tone: "recalled",
      label: "Recalled",
      title: "Do not sell or take this medicine",
      advice: "This batch has been recalled. Return it to the pharmacy.",
    };
  if (o.status === "NOT_FOUND")
    return {
      tone: "recalled",
      label: "Unknown batch",
      title: "Possibly counterfeit",
      advice: "No batch with this manufacturer and number exists. Check what you typed; if it is correct, report the product.",
    };
  if (o.status === "EXPIRED")
    return {
      tone: "expired",
      label: "Expired",
      title: "This batch is past its expiry date",
      advice: "Do not use it.",
    };

  const c = o.serialCheck;
  if (c?.state === "invalid")
    return {
      tone: "recalled",
      label: "Serial not recognised",
      title: "This box does not belong to the batch",
      advice: "Possibly counterfeit. Do not use it and report it to the pharmacy.",
    };
  if (c?.state === "valid" && c.sold)
    return {
      tone: "expired",
      label: "Already sold",
      title: "This box was already sold",
      advice: "Normal if you bought it yourself. If someone offers it to you as new, it may be a cloned box.",
    };
  if (c?.state === "valid")
    return {
      tone: "genuine",
      label: "Genuine",
      title: "Authentic box, not sold yet",
      advice: "The batch is registered and active, and this box is part of it.",
    };
  return {
    tone: "genuine",
    label: "Genuine batch",
    title: "This batch is registered and active",
    advice:
      c?.state === "no-root"
        ? "Box-level check is not available for this batch."
        : c?.state === "no-proof"
          ? "Scan the QR code on the box to check that box too."
          : "Add the serial printed on the box for full assurance.",
  };
}
