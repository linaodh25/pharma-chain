import type { Interface } from "ethers";

/** Contract errors translated into sentences people understand (Frontend Brief section 9, Website spec section 5). */
const MESSAGES: Record<string, string> = {
  NotAuthorized: "Your organisation is not allowed to do this action.",
  AccessControlUnauthorizedAccount: "Your wallet does not have the required role.",
  NotModule: "System configuration error: contact the regulator (module not registered).",
  BatchNotFound: "This batch does not exist.",
  BatchRecalled: "This batch is recalled. It cannot be moved or sold.",
  BatchExpired: "This batch is expired. It cannot be registered, moved or sold.",
  EmptyField: "The batch number and the drug name cannot be empty.",
  AlreadyRecalled: "This batch is already recalled.",
  NotRecalled: "This batch is not recalled, so there is nothing to lift.",
  BatchAlreadyExists: "You already registered this batch number.",
  InvalidDates: "The expiry date must be after the manufacture date, and the manufacture date cannot be in the future.",
  RootAlreadySet: "The serial numbers of this batch were already published.",
  InvalidRoot: "The serial numbers list is invalid.",
  InvalidProof: "The serial or its proof is wrong.",
  SerialAlreadySold: "This serial was already sold (possible cloned box).",
  TransferNotAllowed: "This route is not allowed (for example distributor to distributor).",
  NotCurrentOwner: "You do not hold this batch.",
  TransferAlreadyPending: "A transfer is already pending for this batch.",
  NoPendingTransfer: "There is no pending transfer for this batch.",
  NotPendingReceiver: "You are not the receiver of this transfer.",
  NotPendingSender: "You are not the sender of this transfer.",
  SelfTransfer: "Invalid receiver address.",
  InvalidAddress: "Invalid receiver address.",
};

export function friendlyError(e: unknown, interfaces: Interface[] = []): string {
  const err = e as { code?: string | number; revert?: { name?: string }; data?: string; info?: { error?: { code?: number } }; shortMessage?: string };

  if (err?.code === "ACTION_REJECTED" || err?.code === 4001 || err?.info?.error?.code === 4001) return "Transaction cancelled. Nothing was changed.";

  let name = err?.revert?.name;
  if (!name && typeof err?.data === "string") {
    for (const iface of interfaces) {
      try {
        name = iface.parseError(err.data)?.name;
        if (name) break;
      } catch {
        /* not this contract's error */
      }
    }
  }
  if (name && MESSAGES[name]) return MESSAGES[name];
  if (err?.code === "NETWORK_ERROR") return "Please switch to the right network and try again.";
  if (err?.code === "INSUFFICIENT_FUNDS") return "Your wallet does not have enough test ETH to pay the network fee.";
  return err?.shortMessage ?? "Something went wrong. Nothing was changed.";
}
