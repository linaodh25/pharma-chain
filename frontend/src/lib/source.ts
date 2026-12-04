import { createChainSource, deployed } from "./chain";
import { demoSource } from "./demo";
import type { VerifySource } from "./types";

/** Real contracts when src/config/contracts.json exists, sample data otherwise. */
export const source: VerifySource = deployed ? createChainSource(deployed) : demoSource;
