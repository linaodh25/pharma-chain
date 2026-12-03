import { BrowserProvider, Contract, id } from "ethers";
import { useCallback, useEffect, useState } from "react";
import { deployed, SEPOLIA_CHAIN_ID } from "./chain";

interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, cb: (...args: unknown[]) => void): void;
  removeListener?(event: string, cb: (...args: unknown[]) => void): void;
}

declare global {
  interface Window {
    ethereum?: Eip1193;
  }
}

export const ROLE_NAMES = ["REGULATOR", "MANUFACTURER", "DISTRIBUTOR", "PHARMACY"] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export interface WalletState {
  status: "idle" | "connecting" | "connected" | "error";
  address?: string;
  chainId?: number;
  roles?: RoleName[];
  error?: string;
}

const targetChainId = deployed?.chainId ?? SEPOLIA_CHAIN_ID;
const DISCONNECTED_KEY = "pc-wallet-disconnected";

async function readRoles(address: string): Promise<RoleName[] | undefined> {
  if (!deployed || !window.ethereum) return undefined;
  const provider = new BrowserProvider(window.ethereum);
  const registry = new Contract(deployed.BatchRegistry.address, deployed.BatchRegistry.abi, provider);
  const flags = await Promise.all(ROLE_NAMES.map((r) => registry.hasRole(id(r), address) as Promise<boolean>));
  return ROLE_NAMES.filter((_, i) => flags[i]);
}

/** MetaMask connection. The wallet is the identity: no password, no private key ever. */
export function useWallet() {
  const [state, setState] = useState<WalletState>({ status: "idle" });
  const hasWallet = typeof window !== "undefined" && !!window.ethereum;

  const refresh = useCallback(async () => {
    if (!window.ethereum) return;
    const accounts = (await window.ethereum.request({ method: "eth_accounts" })) as string[];
    if (!accounts.length) return setState({ status: "idle" });
    const chainId = Number(await window.ethereum.request({ method: "eth_chainId" }));
    const roles = chainId === targetChainId ? await readRoles(accounts[0]).catch(() => undefined) : undefined;
    setState({ status: "connected", address: accounts[0], chainId, roles });
  }, []);

  const connect = useCallback(async () => {
    if (!window.ethereum) return;
    sessionStorage.removeItem(DISCONNECTED_KEY);
    setState((s) => ({ ...s, status: "connecting", error: undefined }));
    try {
      await window.ethereum.request({ method: "eth_requestAccounts" });
      await refresh();
    } catch (e) {
      const rejected = (e as { code?: number }).code === 4001;
      setState({ status: "error", error: rejected ? "Connection cancelled in MetaMask. Nothing was changed." : "Could not connect to MetaMask." });
    }
  }, [refresh]);

  const switchNetwork = useCallback(async () => {
    await window.ethereum?.request({ method: "wallet_switchEthereumChain", params: [{ chainId: `0x${targetChainId.toString(16)}` }] });
  }, []);

  // Reconnect silently on page load: eth_accounts only returns accounts the user already authorised
  // (no MetaMask popup), unless they pressed Disconnect in this tab.
  useEffect(() => {
    if (!deployed || sessionStorage.getItem(DISCONNECTED_KEY)) return;
    void refresh().catch(() => {});
  }, [refresh]);

  useEffect(() => {
    const eth = window.ethereum;
    if (!eth?.on) return;
    // Never keep stale permissions: reload roles when the account or network changes.
    const onChange = () => void refresh();
    eth.on("accountsChanged", onChange);
    eth.on("chainChanged", onChange);
    return () => {
      eth.removeListener?.("accountsChanged", onChange);
      eth.removeListener?.("chainChanged", onChange);
    };
  }, [refresh]);

  const disconnect = useCallback(() => {
    sessionStorage.setItem(DISCONNECTED_KEY, "1");
    setState({ status: "idle" });
  }, []);

  return { state, hasWallet, connect, switchNetwork, targetChainId, disconnect };
}
