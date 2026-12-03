import { isDemo } from "./actions";
import { DEMO_ACTOR, demoActorRoles } from "./demo";
import { source } from "./source";
import type { RoleLabel } from "./types";
import type { useWallet } from "./wallet";

/** Who is using the app: the demo organisation, or the connected wallet with its on-chain roles. */
export interface Identity {
  address?: string;
  name?: string;
  roles: RoleLabel[];
  /** Wallet connected on the right network (always true in demo mode). */
  ready: boolean;
}

const LABEL: Record<string, RoleLabel> = { REGULATOR: "Regulator", MANUFACTURER: "Manufacturer", DISTRIBUTOR: "Distributor", PHARMACY: "Pharmacy" };

export function identityOf(wallet: ReturnType<typeof useWallet>): Identity {
  if (isDemo) return { address: DEMO_ACTOR.address, name: DEMO_ACTOR.name, roles: demoActorRoles(), ready: true };
  const { state } = wallet;
  const address = state.status === "connected" ? state.address : undefined;
  return {
    address,
    name: address ? source.nameOf(address) : undefined,
    roles: (state.roles ?? []).map((r) => LABEL[r]),
    ready: !!address && state.chainId === wallet.targetChainId,
  };
}

export const sameAddress = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
