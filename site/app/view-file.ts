import { createHash } from "node:crypto";

/** The data file holding one address's view. */
export function viewFileName(address: string): string {
  return `${createHash("sha256").update(address).digest("hex").slice(0, 24)}.json`;
}
