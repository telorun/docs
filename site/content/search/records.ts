// The one list of what can be found: page sections, standard library kinds, commands and
// diagnostic codes, each with its own address. The search index is built from it, and it is written
// whole for other readers of the same list.
import type { KindCatalog } from "../explore/kind-catalog.ts";
import type { PageSection } from "../markdown.ts";

export interface SearchRecord {
  type: "page" | "section" | "kind" | "command" | "code";
  title: string;
  /** The title of the page holding it. */
  page: string;
  /** Site-relative, `/next` included. */
  url: string;
  description: string;
  text: string;
  /** On a `kind` record. */
  kind?: {
    id: string;
    module: string;
    /** The module's published ref, without a version. */
    ref: string;
    version: string;
    /** The `imports:` line's value. No integrity pin: a release's sources do not hold it. */
    import: string;
    fields: { name: string; type: string; required: boolean; description: string }[];
  };
}

/** What a query must be, lowercased, to put a record first. */
export interface ExactName {
  name: string;
  type: SearchRecord["type"];
  title: string;
  url: string;
  description: string;
}

const COMMAND = /^(telo(?: [a-z][a-z-]*)+)(?=$|\s)/;

export function pageRecords(page: string, url: string, sections: PageSection[]): SearchRecord[] {
  return sections.map((section) => ({
    type: section.id === null ? "page" : "section",
    title: section.title ?? page,
    page,
    url: section.id === null ? url : `${url}#${section.id}`,
    description: section.description,
    text: section.text,
  }));
}

/** A command record for each section headed by a command of the CLI. */
export function commandRecords(page: string, url: string, sections: PageSection[]): SearchRecord[] {
  return sections.flatMap((section) => {
    const command = section.id === null ? null : COMMAND.exec(section.title ?? "")?.[1];
    if (!command) return [];
    return [{ type: "command" as const, title: command, page, url: `${url}#${section.id}`, description: section.description, text: section.text }];
  });
}

export function codeRecord(page: string, url: string, code: string, text: string): SearchRecord {
  return { type: "code", title: code, page, url: `${url}#${code}`, description: text, text };
}

/** A record for each kind the standard library exports, at its entry on that page. */
export function kindRecords(page: string, url: string, catalog: KindCatalog, anchors: Set<string>): SearchRecord[] {
  return [...catalog.modules.values()].flatMap((module) =>
    module.exports.flatMap((name) => {
      const kind = catalog.kinds.get(`${module.name}.${name}`);
      if (!kind || !anchors.has(kind.id)) return [];
      const ref = `oci://ghcr.io/telorun/${module.directory}`;
      return [{
        type: "kind" as const,
        title: kind.id,
        page,
        url: `${url}#${kind.id}`,
        description: kind.description || module.description,
        text: [kind.id, kind.description, module.description, ...kind.fields.map((f) => `${f.name} ${f.description}`)].join("\n"),
        kind: {
          id: kind.id,
          module: module.directory,
          ref,
          version: module.version,
          import: `${ref}@${module.version}`,
          fields: kind.fields,
        },
      }];
    }),
  );
}

/** The alias each module is most often imported under in the documentation's manifests. */
export function usualAliases(imports: [string, string][]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const [alias, directory] of imports) {
    const of = counts.get(directory) ?? new Map<string, number>();
    of.set(alias, (of.get(alias) ?? 0) + 1);
    counts.set(directory, of);
  }
  return new Map([...counts].map(([directory, of]) => [directory, [...of].sort((a, b) => b[1] - a[1])[0][0]]));
}

/** Every code, command and kind name; a kind also under the alias its module is usually imported as. */
export function exactNames(records: SearchRecord[], aliases: Map<string, string>): ExactName[] {
  return records.flatMap((record) => {
    if (record.type !== "kind" && record.type !== "command" && record.type !== "code") return [];
    const names = [record.title];
    const alias = record.kind && aliases.get(record.kind.module);
    if (alias) names.push(`${alias}.${record.title.split(".")[1]}`);
    return [...new Set(names.map((name) => name.toLowerCase()))].map((name) => ({
      name,
      type: record.type,
      title: record.title,
      url: record.url,
      description: record.description,
    }));
  });
}
