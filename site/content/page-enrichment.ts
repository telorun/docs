// What a rendered page gets that needs more than its own Markdown: its complete manifests made
// explorable by the version's engine.
import { createHash } from "node:crypto";
import { statSync } from "node:fs";
import path from "node:path";

import type { CodeBlockData, ContentNode } from "../app/page-model.ts";
import { loadLanguageServer } from "./engine.ts";
import { isCompleteManifest } from "./explore/complete-manifest.ts";
import { EditorHost } from "./explore/editor-host.ts";
import { exploreManifest } from "./explore/exploration.ts";
import type { KindCatalog } from "./explore/kind-catalog.ts";
import type { CodeHighlighter } from "./highlight.ts";
import type { SourceTree } from "./source-tree.ts";

const ENGINE_INPUTS = /^(modules\/.+\.(ya?ml|json)|sdk\/builtins\/)/;

/** Changes whenever the engine of a checkout, or what it reads there, does. */
function stampOf(tree: SourceTree, version: string, from: string, checkout: boolean): string {
  if (!checkout) return `${version} ${from}`;
  const stamps = [...[...tree.files].filter((file) => ENGINE_INPUTS.test(file)), "packages/language-server/dist/language-server.mjs"]
    .map((file) => `${file}:${statSync(path.join(tree.directory, file), { throwIfNoEntry: false })?.mtimeMs}`);
  return `${tree.directory} ${from} ${createHash("sha256").update(stamps.join("\n")).digest("hex")}`;
}

export interface Explorer {
  /** Makes every complete manifest of a body explorable, in place. */
  explore(body: ContentNode[], report: (message: string) => void): Promise<void>;
  /** Aliases the standard library is imported under, across every manifest explored. */
  imports: [string, string][];
  manifests: { found: number; explored: number };
}

export async function createExplorer(options: {
  tree: SourceTree;
  checkout: boolean;
  version: string;
  cacheDirectory: string;
  catalog: KindCatalog;
  highlight: CodeHighlighter;
  writeData(address: string, content: string): void;
}): Promise<Explorer> {
  const { tree, version, catalog, highlight } = options;
  const server = await loadLanguageServer({
    checkout: options.checkout ? tree.directory : null,
    version,
    cacheDirectory: options.cacheDirectory,
  });
  const host = new EditorHost(server, tree);
  const stamp = stampOf(tree, version, server.from, options.checkout);
  const imports: [string, string][] = [];
  const manifests = { found: 0, explored: 0 };

  const enrich = async (code: CodeBlockData, report: (message: string) => void) => {
    manifests.found++;
    const name = code.title ?? /name:\s*([A-Za-z0-9_]+)/.exec(code.source)?.[1] ?? "unnamed";
    try {
      const explored = await exploreManifest({ source: code.source, stamp, host, catalog });
      const data = JSON.stringify(explored.exploration);
      const url = `/_explore/${createHash("sha256").update(data).digest("hex").slice(0, 16)}.json`;
      options.writeData(url, data);
      code.explore = { ...explored.exploration, url };
      code.html = highlight(code.source, code.lang, explored.marks);
      imports.push(...explored.imports);
      manifests.explored++;
    } catch (error) {
      report(`the manifest ${name} is not explorable: ${(error as Error).message}`);
    } finally {
      for (const line of host.takeLog()) report(`manifest ${name}, telo engine: ${line}`);
    }
  };

  const explore: Explorer["explore"] = async (body, report) => {
    for (const node of body) {
      if (node.type === "code" && isCompleteManifest(node.lang, node.source)) await enrich(node, report);
      else if (node.type === "element" && node.children) await explore(node.children, report);
    }
  };
  return { imports, manifests, explore };
}
