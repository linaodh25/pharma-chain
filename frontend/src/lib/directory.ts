import type { Organization } from "./types";

/**
 * Off-chain organisation directory (Website spec, section 6): address → name, role, city.
 * Starts from src/config/organizations.json and is completed by the regulator on the Users & Roles
 * page (kept in this browser). Names can be wrong, so the address is always shown next to them.
 */
const KEY = "pc-directory";

export function loadLocalDirectory(): Organization[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Organization[];
  } catch {
    return [];
  }
}

export function saveDirectoryEntry(org: Organization) {
  const list = loadLocalDirectory().filter((o) => o.address.toLowerCase() !== org.address.toLowerCase());
  try {
    localStorage.setItem(KEY, JSON.stringify([...list, org]));
  } catch {
    /* storage blocked: the name is simply not kept */
  }
}

/** File entries first, then local ones (a local entry overrides the file for the same address). */
export function mergeDirectory(file: Organization[]): Organization[] {
  const local = loadLocalDirectory();
  const out = file.filter((o) => !local.some((l) => l.address.toLowerCase() === o.address.toLowerCase()));
  return [...out, ...local];
}
