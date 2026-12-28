// The released versions of the platform's programs, read from its release ledger.
import { parse as parseYaml } from "yaml";

export const PLATFORM_LEDGER = ".changes/ledger.yaml";

const PROGRAMS = [
  ["Control plane", "apps/control-plane"],
  ["Studio", "apps/studio"],
  ["Studio server", "apps/studio-server"],
];

/** Each program as a page names it, and the units the ledger holds no version of. */
export function platformPrograms(ledger: string): { programs: string[]; missing: string[] } {
  const units = (parseYaml(ledger) as { units?: Record<string, { version?: string }> } | null)?.units ?? {};
  const programs: string[] = [];
  const missing: string[] = [];
  for (const [label, unit] of PROGRAMS) {
    const version = units[unit]?.version;
    if (version) programs.push(`${label} ${version}`);
    else missing.push(unit);
  }
  return { programs, missing };
}
