/** Mirrors enum VerifyResult in contracts/shared/Shared.sol. */
export type BatchStatus = "NOT_FOUND" | "GENUINE" | "RECALLED" | "EXPIRED";
export const VERIFY_RESULT: BatchStatus[] = ["NOT_FOUND", "GENUINE", "RECALLED", "EXPIRED"];

export interface BatchInfo {
  batchNumber: string;
  drugName: string;
  manufactureDate: number; // unix seconds
  expiryDate: number; // unix seconds
  manufacturer: string;
  currentOwner: string;
}

export type SerialCheck =
  | { state: "no-root" } // no Merkle root published for this batch
  | { state: "no-proof" } // serial typed by hand and no proof available
  | { state: "invalid" } // proof does not match the root
  | { state: "valid"; sold: boolean; soldBy?: string; soldOn?: string };

export interface TraceLine {
  call: string;
  value: string;
  tone: "neutral" | "good" | "warn" | "bad";
}

export interface VerifyRequest {
  batchId?: string;
  manufacturer?: string;
  batchNumber?: string;
  serial?: string;
  proof?: string[];
}

export interface VerifyOutcome {
  batchId: string;
  status: BatchStatus;
  batch?: BatchInfo;
  serial?: string;
  serialCheck?: SerialCheck;
  custody?: string[];
}

export interface Organization {
  name: string;
  address: string;
  role: "Regulator" | "Manufacturer" | "Distributor" | "Pharmacy";
  city?: string;
}

export type RoleLabel = Organization["role"];

/** One holder in the custody chain. The first step is the registration by the manufacturer. */
export interface CustodyStep {
  holder: string;
  role?: RoleLabel;
  kind: "registered" | "received";
  at?: number; // unix seconds
  tx?: string;
}

export interface RecallEvent {
  recalled: boolean; // false = recall lifted
  by: string;
  at?: number;
  tx?: string;
}

export interface BatchDetails {
  batchId: string;
  status: BatchStatus;
  batch?: BatchInfo;
  custody: CustodyStep[];
  pending?: { from: string; to: string; at?: number };
  recalls: RecallEvent[];
  serialsSet: boolean;
  soldCount: number;
  /** Base URL for transaction links, when the network has a public explorer. */
  explorerTx?: string;
}

export interface RegisterInput {
  batchNumber: string;
  drugName: string;
  manufactureDate: number; // unix seconds
  expiryDate: number; // unix seconds
}

export interface VerifySource {
  batchExists(batchId: string): Promise<boolean>;
  /** Merkle root of the batch's serial numbers, or undefined when not published yet. */
  serialsRoot(batchId: string): Promise<string | undefined>;
  /** Everything known about one batch, for the Batch Details page. */
  details(batchId: string): Promise<BatchDetails>;
  /** "demo" uses sample data in the browser; "chain" reads the deployed contracts. */
  mode: "demo" | "chain";
  networkLabel: string;
  manufacturers: Organization[];
  nameOf(address: string): string | undefined;
  verify(req: VerifyRequest, onTrace: (line: TraceLine) => void): Promise<VerifyOutcome>;
}
