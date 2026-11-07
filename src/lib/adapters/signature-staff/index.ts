import type { SourceMode } from "../../domain/types";
import type { SignatureStaffAdapter } from "./types";
import { createDemoSignatureAdapter } from "./demo";
import { createLiveSignatureAdapter } from "./live";

export function getSignatureStaffAdapter(mode: SourceMode): SignatureStaffAdapter | null {
  if (mode === "off") return null;
  return mode === "live" ? createLiveSignatureAdapter() : createDemoSignatureAdapter();
}

export type { SignatureStaffAdapter } from "./types";
