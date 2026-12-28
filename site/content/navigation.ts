// `navigation.yaml`: the only list of pages, and every page's address.
import { LineCounter, isMap, isSeq, parseDocument, type Node } from "yaml";

import { SOURCE_NAMES, type SourceName } from "./sources.ts";

export interface PageEntry {
  label: string;
  source: SourceName;
  file: string;
  address: string;
  line: number;
}

/** The page a tab writes itself: its label, `description`, and a card for each of its pages. */
export interface TabIndex {
  address: string;
  description: string;
  line: number;
}

export interface NavigationTab {
  label: string;
  index: TabIndex | null;
  groups: { label: string | null; collapsed: boolean; pages: PageEntry[] }[];
}

/** What an address may be, the home `/` aside. */
export const ADDRESS = /^(\/[a-z0-9][a-z0-9-]*)+$/;

export function parseNavigation(text: string): NavigationTab[] {
  const lines = new LineCounter();
  const document = parseDocument(text, { lineCounter: lines });
  const lineOf = (node: unknown) => lines.linePos((node as Node | undefined)?.range?.[0] ?? 0).line;
  const fail = (node: unknown, message: string): never => {
    throw new Error(`navigation.yaml:${lineOf(node)}  ${message}`);
  };
  if (document.errors.length > 0) {
    throw new Error(`navigation.yaml:${lines.linePos(document.errors[0].pos[0]).line}  ${document.errors[0].message}`);
  }
  const root = document.contents;
  if (!isSeq(root)) return fail(root, "expected a list of tabs");
  return root.items.map((tab) => {
    if (!isMap(tab) || typeof tab.get("tab") !== "string") return fail(tab, "a tab is `tab:` with `groups:`");
    const groups = tab.get("groups", true);
    if (!isSeq(groups)) return fail(tab, "a tab needs a `groups:` list");
    const index = tab.get("index", true);
    let tabIndex: TabIndex | null = null;
    if (index !== undefined) {
      const address = isMap(index) ? index.get("address") : undefined;
      const description = isMap(index) ? index.get("description") : undefined;
      if (typeof address !== "string" || typeof description !== "string") {
        return fail(index, "an index is `{ address, description }`");
      }
      if (!ADDRESS.test(address)) return fail(index, `"${address}" is not an address`);
      tabIndex = { address, description, line: lineOf(index) };
    }
    return {
      label: String(tab.get("tab")),
      index: tabIndex,
      groups: groups.items.map((group) => {
        if (!isMap(group)) return fail(group, "a group is `pages:` with an optional `label:` and `collapsed:`");
        const pages = group.get("pages", true);
        if (!isSeq(pages)) return fail(group, "a group needs a `pages:` list");
        return {
          label: group.has("label") ? String(group.get("label")) : null,
          collapsed: group.get("collapsed") === true,
          pages: pages.items.map((entry): PageEntry => {
            if (!isMap(entry)) return fail(entry, "a page is `{ label, page, address }`");
            const label = entry.get("label");
            const page = entry.get("page");
            const address = entry.get("address");
            if (typeof label !== "string" || typeof page !== "string" || typeof address !== "string") {
              return fail(entry, "a page is `{ label, page, address }`");
            }
            const [source, ...rest] = page.split(":");
            if (!SOURCE_NAMES.includes(source as SourceName) || rest.length !== 1 || !rest[0].endsWith(".md")) {
              return fail(entry, `page "${page}" is not <source>:<path>.md`);
            }
            if (!ADDRESS.test(address)) return fail(entry, `"${address}" is not an address`);
            return { label, source: source as SourceName, file: rest[0], address, line: lineOf(entry) };
          }),
        };
      }),
    };
  });
}

export interface NavigationProblem {
  line: number;
  /** The entry's address, where the problem is shown. */
  address: string;
  message: string;
  /** Reported, without failing the build. */
  warning?: true;
}

export interface EditionNavigation {
  /** The tabs as one edition shows them: the pages it has, plus the ones no edition has. */
  tabs: NavigationTab[];
  byAddress: Map<string, PageEntry>;
  /** `<source>:<file>` to address. */
  byPage: Map<string, string>;
  /** `<source>:<file>` of a path this edition lacks, to the address another path of it has here. */
  moved: Map<string, string>;
}

export const pageKey = (source: SourceName, file: string) => `${source}:${file}`;

/**
 * Resolves the navigation for each edition. An address may be listed twice while a release moves
 * its page: each edition shows the path it has. A listed page that no edition has is an error, or,
 * where a redirect takes its address, a warning.
 */
export function resolveNavigation(
  navigation: NavigationTab[],
  editions: ((source: SourceName, file: string) => boolean)[],
  releases: string,
  redirected: ReadonlySet<string> = new Set(),
): { editions: EditionNavigation[]; problems: NavigationProblem[] } {
  const problems: NavigationProblem[] = [];
  const entries = navigation.flatMap((tab) => tab.groups.flatMap((group) => group.pages));
  const listedAt = new Map<string, PageEntry[]>();
  for (const entry of entries) {
    listedAt.set(entry.address, [...(listedAt.get(entry.address) ?? []), entry]);
  }
  const indexes = new Set<string>();
  for (const { index } of navigation) {
    if (!index) continue;
    if (listedAt.has(index.address) || indexes.has(index.address)) {
      problems.push({ line: index.line, address: index.address, message: `${index.address} is listed twice` });
    }
    indexes.add(index.address);
  }
  const addressOfPage = new Map<string, string>();
  for (const entry of entries) {
    const key = pageKey(entry.source, entry.file);
    const other = addressOfPage.get(key);
    if (other !== undefined && other !== entry.address) {
      problems.push({ line: entry.line, address: entry.address, message: `${key} is already listed at ${other}` });
    }
    addressOfPage.set(key, entry.address);
  }
  for (const entry of entries) {
    if (!editions.some((has) => has(entry.source, entry.file))) {
      const shadowed = listedAt.get(entry.address)!.some((o) => editions.some((has) => has(o.source, o.file)));
      if (shadowed) continue;
      const at = { line: entry.line, address: entry.address };
      const page = pageKey(entry.source, entry.file);
      if (redirected.has(entry.address)) {
        const message = `${page} is in no release this site is built from, and redirects.yaml takes ${entry.address}: drop this line`;
        problems.push({ ...at, message, warning: true });
      } else {
        problems.push({ ...at, message: `${page} is in ${releases}` });
      }
    }
  }
  const resolved = editions.map((has): EditionNavigation => {
    const byAddress = new Map<string, PageEntry>();
    for (const [address, listed] of listedAt) {
      const present = listed.filter((entry) => has(entry.source, entry.file));
      if (present.length > 1) {
        problems.push({ line: present[1].line, address, message: `${address} is listed twice` });
      }
      if (present[0]) byAddress.set(address, present[0]);
      else if (!redirected.has(address) && !listed.some((e) => editions.some((other) => other(e.source, e.file)))) {
        byAddress.set(address, listed[0]);
      }
    }
    const tabs = navigation.map((tab) => ({
      label: tab.label,
      index: tab.index,
      groups: tab.groups
        .map((group) => ({ ...group, pages: group.pages.filter((entry) => byAddress.get(entry.address) === entry) }))
        .filter((group) => group.pages.length > 0),
    }));
    const byPage = new Map([...byAddress.values()].map((e) => [pageKey(e.source, e.file), e.address]));
    const moved = new Map(
      entries
        .filter((e) => byAddress.has(e.address) && !has(e.source, e.file))
        .map((e) => [pageKey(e.source, e.file), e.address]),
    );
    return { tabs: tabs.filter((tab) => tab.groups.length > 0), byAddress, byPage, moved };
  });
  const seen = new Set<string>();
  return {
    editions: resolved,
    problems: problems.filter((p) => !seen.has(`${p.line}${p.message}`) && seen.add(`${p.line}${p.message}`)),
  };
}
