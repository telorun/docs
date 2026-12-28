// Addresses inside the two reference pages that list things in tables: a diagnostic code's row, and
// a standard library module's row with each kind it names.
import type { Element } from "hast";
import { toString } from "hast-util-to-string";

import type { KindCatalog } from "../explore/kind-catalog.ts";

const elements = (node: Element, tag: string): Element[] =>
  node.children.flatMap((child) =>
    child.type !== "element" ? [] : child.tagName === tag ? [child] : elements(child, tag),
  );

export interface TableAnchors {
  decorate(element: Element): void;
  /** Ids given out. */
  ids: Set<string>;
}

/** A row whose first cell is a code gets that code as its id; a further code in that cell, its own. */
export function codeAnchors(found: (code: string, text: string) => void): TableAnchors {
  const ids = new Set<string>();
  return {
    ids,
    decorate(element) {
      if (element.tagName !== "tr") return;
      const [first, ...rest] = elements(element, "td");
      if (!first) return;
      const text = rest.map((cell) => toString(cell).trim()).join(" ");
      let row: Element | null = element;
      for (const code of elements(first, "code")) {
        const name = toString(code).trim();
        if (!/^[A-Z][A-Z0-9_]+$/.test(name) || ids.has(name)) continue;
        ids.add(name);
        (row ?? code).properties.id = name;
        row = null;
        found(name, text);
      }
    },
  };
}

/** A module's row gets `module-<name>` as its id, and each kind it names the kind's own. */
export function libraryAnchors(catalog: KindCatalog): TableAnchors {
  const ids = new Set<string>();
  return {
    ids,
    decorate(element) {
      if (element.tagName !== "tr") return;
      const [first, second] = elements(element, "td");
      const module = first && catalog.modules.get(toString(first).trim());
      // Prefixed: a module's bare name can be a heading's id on the same page ("ai", "ui").
      const row = module && `module-${module.directory}`;
      if (!row || ids.has(row)) return;
      ids.add(row);
      element.properties.id = row;
      for (const code of second ? elements(second, "code") : []) {
        const id = `${module.name}.${toString(code).trim()}`;
        if (ids.has(id) || !catalog.kinds.has(id)) continue;
        ids.add(id);
        code.properties.id = id;
      }
    },
  };
}
