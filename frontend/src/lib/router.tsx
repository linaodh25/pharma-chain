import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from "react";

/** Tiny client-side router: the site only has a handful of routes, so no dependency needed. */
const EVENT = "pc:navigate";

export function navigate(to: string) {
  window.history.pushState({}, "", to);
  window.dispatchEvent(new Event(EVENT));
  const hash = to.split("#")[1];
  if (!hash) window.scrollTo({ top: 0 });
  // Wait for the target page to render, then scroll to the section.
  else setTimeout(() => document.getElementById(hash)?.scrollIntoView(), 30);
}

export function usePath(): string {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    window.addEventListener("popstate", update);
    window.addEventListener(EVENT, update);
    return () => {
      window.removeEventListener("popstate", update);
      window.removeEventListener(EVENT, update);
    };
  }, []);
  return path;
}

export type Route =
  | { name: "home" }
  | { name: "batch"; batchId: string }
  | { name: "register" }
  | { name: "serials"; batchId: string }
  | { name: "recalls" }
  | { name: "dashboard" }
  | { name: "batches" }
  | { name: "transfers" }
  | { name: "dispense" }
  | { name: "users" }
  | { name: "system" }
  | { name: "activity" };

const APP_PAGES: Record<string, Route["name"]> = {
  "/app": "dashboard",
  "/app/batches": "batches",
  "/app/transfers": "transfers",
  "/app/dispense": "dispense",
  "/app/users": "users",
  "/app/system": "system",
  "/app/activity": "activity",
};

export const REGISTER_PATH = "/app/batches/new";
export const RECALLS_PATH = "/app/recalls";

export function matchRoute(path: string): Route {
  if (path.replace(/\/$/, "") === REGISTER_PATH) return { name: "register" };
  if (path.replace(/\/$/, "") === RECALLS_PATH) return { name: "recalls" };
  const page = APP_PAGES[path.replace(/\/$/, "") || "/"];
  if (page) return { name: page } as Route;
  const sm = path.match(/^\/app\/batches\/([^/]+)\/serials\/?$/);
  if (sm) return { name: "serials", batchId: decodeURIComponent(sm[1]) };
  const m = path.match(/^\/batch\/([^/]+)\/?$/);
  if (m) return { name: "batch", batchId: decodeURIComponent(m[1]) };
  return { name: "home" }; // "/" and "/verify" both show the landing page
}

export const batchPath = (batchId: string) => `/batch/${batchId}`;
export const recallsPath = (batchId?: string) => (batchId ? `${RECALLS_PATH}?b=${batchId}` : RECALLS_PATH);
/** Pages that accept a batch to preselect: /app/transfers?b=…, /app/dispense?b=… */
export const withBatch = (path: string, batchId?: string) => (batchId ? `${path}?b=${batchId}` : path);
/** The ?b= query of the current URL (a batch preselected by a shortcut). */
export const queryBatch = () => new URLSearchParams(window.location.search).get("b") ?? "";

/** Fired after every write action so lists and badges reload. */
export const DATA_EVENT = "pc:data-changed";
export const dataChanged = () => window.dispatchEvent(new Event(DATA_EVENT));
export function useDataVersion(): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    const bump = () => setV((x) => x + 1);
    window.addEventListener(DATA_EVENT, bump);
    return () => window.removeEventListener(DATA_EVENT, bump);
  }, []);
  return v;
}

export const serialsPath = (batchId: string) => `/app/batches/${batchId}/serials`;

/** <a> that navigates without a page reload (keeps normal behaviour for new-tab clicks). */
export function Link({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      href={href}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || href.startsWith("http")) return;
        e.preventDefault();
        navigate(href);
      }}
      {...rest}
    />
  );
}
