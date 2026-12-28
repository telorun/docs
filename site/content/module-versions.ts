// `@<version>` in a package ref is printed as the version that package has in the same tree.
import { parseAllDocuments } from "yaml";

import type { SourceTree } from "./source-tree.ts";

const REF = /(oci:\/\/ghcr\.io\/telorun\/[a-z0-9][a-z0-9-]*|@telorun\/[a-z0-9][a-z0-9-]*)@<version>/g;

export function readModuleVersions(tree: SourceTree): Map<string, string> {
  const versions = new Map<string, string>();
  for (const file of tree.files) {
    const module = /^modules\/([^/]+)\/telo\.yaml$/.exec(file)?.[1];
    if (module) {
      for (const document of parseAllDocuments(tree.read(file), { logLevel: "silent" })) {
        // A module that does not parse gives no version; its refs are reported where they are used.
        if (document.errors.length > 0) continue;
        const version = (document.toJS() as { metadata?: { version?: unknown } } | null)?.metadata?.version;
        if (version) {
          versions.set(`oci://ghcr.io/telorun/${module}`, String(version));
          break;
        }
      }
    } else if (file === "package.json" || file.endsWith("/package.json")) {
      let manifest: { name?: unknown; version?: unknown };
      try {
        manifest = JSON.parse(tree.read(file));
      } catch {
        continue; // A broken test fixture is not a package.
      }
      if (typeof manifest.name === "string" && manifest.name.startsWith("@telorun/") && manifest.version) {
        versions.set(manifest.name, String(manifest.version));
      }
    }
  }
  return versions;
}

export function substituteVersions(
  text: string,
  versions: Map<string, string>,
  unresolved: (ref: string) => void = () => {},
): string {
  return text.replace(REF, (full, ref: string) => {
    const version = versions.get(ref);
    if (version) return `${ref}@${version}`;
    unresolved(ref);
    return full;
  });
}
