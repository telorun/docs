// One complete manifest into what the page shows of it: what each name is, and its graphs.
import { createHash } from "node:crypto";
import { isMap } from "yaml";

import type { Exploration } from "../../app/exploration.ts";
import type { CodeMark } from "../highlight.ts";
import type { EditorHost } from "./editor-host.ts";
import { graphsOf, NOT_SHOWN } from "./graphs.ts";
import { markdownHtml } from "./info-html.ts";
import type { KindCatalog } from "./kind-catalog.ts";
import { nodeAt, readManifestText, type Token } from "./manifest-source.ts";

export interface ExploredManifest {
  exploration: Exploration;
  marks: CodeMark[];
  /** `<alias>` to module directory, as the manifest imports the standard library. */
  imports: [string, string][];
}

const LIBRARY_REF = /^oci:\/\/ghcr\.io\/telorun\/([a-z0-9-]+)/;
const cache = new Map<string, ExploredManifest>();

export async function exploreManifest(options: {
  source: string;
  /** Changes whenever the engine or what it reads does. */
  stamp: string;
  host: EditorHost;
  catalog: KindCatalog;
}): Promise<ExploredManifest> {
  const { source, host, catalog } = options;
  const key = createHash("sha256").update(`${options.stamp}\0${source}`).digest("hex");
  const cached = cache.get(key);
  if (cached) return cached;

  const manifest = readManifestText(source);
  const opened = await host.open(source);
  try {
    const viewModel = opened.viewModel;
    const spellings: Record<string, string> = viewModel?.kindSpellings ?? {};
    const references: { source: { kind: string; name: string }; path: string; target: string }[] =
      viewModel?.referenceSites ?? [];
    const infos: string[] = [];
    const seen = new Map<string, number>();
    const info = (markdown: string) => {
      let index = seen.get(markdown);
      if (index === undefined) {
        seen.set(markdown, (index = infos.length));
        infos.push(markdownHtml(markdown));
      }
      return index;
    };
    const description = (kind: string) => catalog.kinds.get(spellings[kind] ?? kind)?.description ?? "";
    const imports: [string, string][] = [];

    const explain = async (token: Token): Promise<string | null> => {
      const document = manifest.documents[token.document];
      if (token.role === "import") {
        const node: any = nodeAt(document.root, token.path);
        const ref = String(isMap(node) ? node.get("source") : (node?.value ?? ""));
        const directory = LIBRARY_REF.exec(ref)?.[1];
        const module = directory ? catalog.modules.get(directory) : undefined;
        if (!module) return null;
        imports.push([token.text, module.directory]);
        return `### ${token.text}\nModule \`${module.directory}\` ${module.version}\n\n${module.description}`;
      }
      const hover = await opened.hover(token.line, token.character);
      if (token.role === "kind") {
        const about = description(token.text);
        if (!about) return hover;
        return `${hover ?? `### ${token.text}`}\n\n${about}`;
      }
      if (token.role === "reference") {
        const written = references.find(
          (site) => site.source.kind === document.kind && site.source.name === document.name && site.path === token.path,
        );
        const name = written?.target ?? token.text;
        const target = manifest.documents.find((d) => d.name === name);
        const head = target?.kind
          ? `### ${name}\n\`${target.kind}\`${description(target.kind) ? `\n\n${description(target.kind)}` : ""}`
          : `### ${name}\nA reference to a resource this page does not show.`;
        return hover ? `${head}\n\n${hover}` : head;
      }
      return hover;
    };

    const marks: CodeMark[] = [];
    const items: number[] = [];
    const kindInfo = new Map<number, number>();
    for (const token of manifest.tokens) {
      const markdown = await explain(token);
      if (!markdown) continue;
      const index = info(markdown);
      if (token.role === "kind") kindInfo.set(token.line + 1, index);
      marks.push({ start: token.start, end: token.end, item: items.length });
      items.push(index);
    }

    const graphs = graphsOf(manifest, viewModel ?? { moduleGraph: null });
    const nodeInfo: Record<string, number> = {};
    for (const node of graphs.resources.nodes) {
      if (node.lines) {
        const line = [...kindInfo.keys()].find((at) => at >= node.lines![0] && at <= node.lines![1]);
        if (line !== undefined) nodeInfo[node.id] = kindInfo.get(line)!;
      }
      const about = description(node.kind);
      nodeInfo[node.id] ??= info(
        node.kind === NOT_SHOWN
          ? `### ${node.name}\nA resource this page does not show.`
          : `### ${node.name}\n\`${node.kind}\`${about ? `\n\n${about}` : ""}`,
      );
    }

    const explored = { exploration: { infos, items, nodeInfo, ...graphs }, marks, imports };
    cache.set(key, explored);
    return explored;
  } finally {
    opened.close();
  }
}
