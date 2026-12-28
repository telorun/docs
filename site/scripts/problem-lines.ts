import type { Problem } from "../content/site-build.ts";

export function problemLine({ severity, where, message }: Problem): string {
  return `${severity.padEnd(8)} ${where}  ${message}`;
}
