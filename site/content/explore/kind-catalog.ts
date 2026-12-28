// What a release says about its own kinds and modules: the standard library's manifests and the
// built-in vocabulary. Hover carries no kind description, so it is read here.
import { parseAllDocuments } from "yaml";

import type { SourceTree } from "../source-tree.ts";

export interface KindField {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface CatalogKind {
  /** Canonical `<Module>.<Name>`. */
  id: string;
  name: string;
  description: string;
  fields: KindField[];
}

export interface CatalogModule {
  /** Directory under `modules/`, the last segment of its ref. */
  directory: string;
  name: string;
  version: string;
  description: string;
  /** Exported kinds, by name. */
  exports: string[];
}

export interface KindCatalog {
  kinds: Map<string, CatalogKind>;
  modules: Map<string, CatalogModule>;
}

const flat = (text: unknown) => (typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "");

function fieldsOf(schema: any): KindField[] {
  const required = new Set<string>(Array.isArray(schema?.required) ? schema.required : []);
  return Object.entries<any>(schema?.properties ?? {}).map(([name, field]) => ({
    name,
    type: Array.isArray(field?.type) ? field.type.join(" | ") : String(field?.type ?? ""),
    required: required.has(name),
    description: flat(field?.description),
  }));
}

function kindOf(module: string, document: any): CatalogKind | null {
  if (!/^Telo\.(Definition|Abstract)$/.test(document?.kind) || !document.metadata?.name) return null;
  const name = String(document.metadata.name);
  return {
    id: `${module}.${name}`,
    name,
    description: flat(document.metadata.description),
    fields: fieldsOf(document.schema),
  };
}

export function readKindCatalog(tree: SourceTree, warn: (message: string) => void): KindCatalog {
  const catalog: KindCatalog = { kinds: new Map(), modules: new Map() };
  for (const file of [...tree.files].sort()) {
    const builtin = /^sdk\/builtins\/[A-Za-z]+\.json$/.test(file);
    const directory = /^modules\/([^/]+)\/telo\.yaml$/.exec(file)?.[1];
    if (builtin) {
      try {
        const kind = kindOf("Telo", JSON.parse(tree.read(file)));
        if (kind) catalog.kinds.set(kind.id, kind);
      } catch (error) {
        warn(`${file}: ${(error as Error).message}`);
      }
    }
    if (!directory) continue;
    const documents = parseAllDocuments(tree.read(file), { logLevel: "silent" });
    const values: any[] = [];
    for (const document of Array.isArray(documents) ? documents : []) {
      if (document.errors.length > 0) warn(`${file}: ${document.errors[0].message.split("\n")[0]}`);
      else values.push(document.toJS({ maxAliasCount: -1 }));
    }
    const library = values.find((v) => v?.kind === "Telo.Library");
    if (!library?.metadata?.name) continue;
    const name = String(library.metadata.name);
    catalog.modules.set(directory, {
      directory,
      name,
      version: String(library.metadata.version ?? ""),
      description: flat(library.metadata.description),
      exports: (library.exports?.kinds ?? []).filter((k: unknown): k is string => typeof k === "string"),
    });
    for (const value of values) {
      const kind = kindOf(name, value);
      if (kind) catalog.kinds.set(kind.id, kind);
    }
  }
  return catalog;
}
