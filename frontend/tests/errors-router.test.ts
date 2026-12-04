import { describe, expect, it } from "vitest";
import { computeBatchId, parseScannedCode } from "../src/lib/batch";
import { friendlyError } from "../src/lib/errors";
import { matchRoute } from "../src/lib/router";

describe("contract errors become sentences (Website spec, section 5)", () => {
  it.each([
    ["NotAuthorized", "Your organisation is not allowed to do this action."],
    ["AccessControlUnauthorizedAccount", "Your wallet does not have the required role."],
    ["BatchRecalled", "This batch is recalled. It cannot be moved or sold."],
    ["BatchExpired", "This batch is expired. It cannot be registered, moved or sold."],
    ["NotModule", "System configuration error: contact the regulator (module not registered)."],
    ["SerialAlreadySold", "This serial was already sold (possible cloned box)."],
    ["TransferNotAllowed", "This route is not allowed (for example distributor to distributor)."],
  ])("%s", (name, text) => expect(friendlyError({ revert: { name } })).toBe(text));

  it("user rejected in MetaMask", () => {
    expect(friendlyError({ code: "ACTION_REJECTED" })).toBe("Transaction cancelled. Nothing was changed.");
    expect(friendlyError({ code: 4001 })).toBe("Transaction cancelled. Nothing was changed.");
  });
});

describe("routes of the site map", () => {
  it.each([
    ["/", "home"],
    ["/verify", "home"],
    ["/app", "dashboard"],
    ["/app/", "dashboard"],
    ["/app/batches", "batches"],
    ["/app/batches/new", "register"],
    ["/app/transfers", "transfers"],
    ["/app/dispense", "dispense"],
    ["/app/recalls", "recalls"],
    ["/app/users", "users"],
    ["/app/system", "system"],
    ["/app/activity", "activity"],
  ])("%s → %s", (path, name) => expect(matchRoute(path).name).toBe(name));

  it("pages with a batch id", () => {
    const id = "0x" + "ab".repeat(32);
    expect(matchRoute(`/batch/${id}`)).toEqual({ name: "batch", batchId: id });
    expect(matchRoute(`/app/batches/${id}/serials`)).toEqual({ name: "serials", batchId: id });
  });
});

const manufacturer = "0x7a3f1c9e5b2d4a6f8e0c1b3d5f7a9c2e4b6d8f01";
describe("parseScannedCode", () => {
  const id = computeBatchId(manufacturer, "B-001");
  it("reads the verify link printed on the labels", () => {
    expect(parseScannedCode(`https://pharmachain.example/verify?b=${id}&s=B-001-000017`)).toMatchObject({ batchId: id, serial: "B-001-000017" });
  });
  it("reads a bare batch id and rejects junk", () => {
    expect(parseScannedCode(id)).toEqual({ batchId: id });
    expect(parseScannedCode("hello")).toBeNull();
  });
});
