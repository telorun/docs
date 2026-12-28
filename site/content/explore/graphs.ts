// The two graphs of a manifest, both views of the module graph the engine gives editors. Nothing
// here names a kind: a step body is whatever the graph reports as step rows.
import { isMap, isScalar, type Node } from "yaml";

import type { ResourceGraph, StepGraph, StepRow, StepSection } from "../../app/exploration.ts";
import { declarationNamed, nodeAt, pathSegments, type ManifestText } from "./manifest-source.ts";

/** The "kind" of a referred resource the manifest does not declare. */
export const NOT_SHOWN = "not on this page";

type Lines = [number, number];
type Located = { node: Node; lines: Lines } | null;

/** The members of the protocol's graph data this reads. */
export interface GraphData {
  nodes: {
    id: string;
    kind: string;
    name: string;
    ownership: string;
    owner?: string;
    ownerSite?: string;
    rows: {
      id: string;
      kind: string;
      name?: string;
      emitted?: string;
      path: string;
      depth: number;
      parent?: string;
      target?: string;
      targetNode?: string;
      variant?: string;
      variantLabel?: string;
      predicate?: string;
      match?: Record<string, unknown>;
    }[];
  }[];
  edges: { from: string; to?: string; toName: string; path: string; row?: string }[];
}

export interface GraphInput {
  moduleGraph: GraphData | null;
  templates?: Record<string, { name: string; graph: GraphData }>;
}

export interface GraphsOfManifest {
  resources: ResourceGraph;
  steps: StepGraph | null;
  open: "resources" | "steps";
}

function locator(manifest: ManifestText, nodes: GraphData["nodes"], within: Node | null) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const found = new Map<string, Located>();
  const at = (node: Node | null): Located => (node?.range ? { node, lines: manifest.linesOf(node) } : null);
  const locate = (id: string): Located => {
    if (found.has(id)) return found.get(id)!;
    found.set(id, null);
    const node = byId.get(id);
    if (!node) return null;
    let result: Located = null;
    if (node.ownership === "inline" && node.owner !== undefined) {
      const owner = locate(node.owner);
      result = owner ? at(nodeAt(owner.node, node.ownerSite ?? "")) : null;
    } else if (node.ownership === "root") {
      result = at(within ?? manifest.documents[0]?.root ?? null);
    } else if (node.ownership !== "imported") {
      const document = within
        ? undefined
        : (manifest.documents.find((d) => d.name === node.name && d.kind === node.kind) ??
          manifest.documents.find((d) => d.name === node.name));
      const roots = within ? [within] : manifest.documents.map((d) => d.root);
      result = at(document?.root ?? roots.map((root) => declarationNamed(root, node.name)).find(Boolean) ?? null);
    }
    found.set(id, result);
    return result;
  };
  return locate;
}

const lastField = (path: string) => [...pathSegments(path)].reverse().find((s) => typeof s === "string") ?? "";

/** An entry's matcher as words, a leading path last: `GET /greet`. */
function matchLabel(match: Record<string, unknown>): string {
  const values = Object.values(match).filter((v) => typeof v === "string" || typeof v === "number").map(String);
  return values.sort((a, b) => Number(a.startsWith("/")) - Number(b.startsWith("/"))).join(" ");
}

/** A branch a step sits in: the array it is an element of, relative to the step holding it. */
function branchOf(holder: Node, holderPath: string, rowPath: string): string | null {
  const relative = pathSegments(rowPath).slice(pathSegments(holderPath).length);
  relative.pop();
  if (relative.length === 0) return null;
  const words = relative.filter((s): s is string => typeof s === "string");
  // A list item holding a branch may carry its own condition beside it.
  if (relative.some((s) => typeof s === "number")) {
    let item: unknown = holder;
    for (const segment of relative.slice(0, -1)) {
      item = isMap(item) ? item.get(segment, true) : (item as { items?: unknown[] })?.items?.[segment as number];
    }
    if (isMap(item)) {
      const condition = item.items
        .map((pair) => pair.value)
        .find((value) => isScalar(value) && typeof value.tag === "string" && value.tag.startsWith("!"));
      if (isScalar(condition)) return `${words.slice(0, -1).join(" ")} ${String(condition.source ?? condition.value)}`;
    }
  }
  return words.join(" ");
}

function stepSections(manifest: ManifestText, graph: GraphData, within: Node | null, prefix: string): StepSection[] {
  const locate = locator(manifest, graph.nodes, within);
  const holders = graph.nodes.filter((node) => node.rows.some((row) => row.kind === "step"));
  const sectionIds = new Map(holders.map((node, index) => [node.id, `${prefix}${index}`]));
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  return holders.flatMap((holder) => {
    const location = locate(holder.id);
    if (!location) return [];
    const rows = holder.rows.filter((row) => row.kind === "step");
    const rowsById = new Map(rows.map((row) => [row.id, row]));
    const placed = rows.map((row) => ({ row, node: nodeAt(location.node, row.path) }));
    placed.sort((a, b) => (a.node?.range?.[0] ?? 0) - (b.node?.range?.[0] ?? 0));
    const sectionId = sectionIds.get(holder.id)!;
    let previous = "";
    const drawn = placed.map(({ row, node }, index): StepRow => {
      const parent = row.parent ? rowsById.get(row.parent) : undefined;
      const parentNode = parent ? nodeAt(location.node, parent.path) : location.node;
      const branch = parent && parentNode ? branchOf(parentNode, parent.path, row.path) : null;
      const key = `${row.parent ?? ""} ${branch ?? ""}`;
      const heading = branch !== null && key !== previous ? branch : null;
      previous = key;
      const target = row.targetNode ? byId.get(row.targetNode) : undefined;
      const called = row.target ?? (target ? target.name || target.kind : undefined);
      const form = (row.variantLabel ?? row.variant ?? "").split("/")[0];
      return {
        id: `${sectionId}-${index}`,
        depth: row.depth,
        name: row.name ?? row.emitted ?? form,
        detail: called ? `calls ${called}` : [form, row.predicate].filter(Boolean).join(" "),
        branch: heading,
        lines: node?.range ? manifest.linesOf(node) : null,
        section: target ? (sectionIds.get(target.id) ?? null) : null,
        target: called ?? null,
      };
    });
    return [{ id: sectionId, title: holder.name || holder.kind, kind: holder.kind, lines: location.lines, rows: drawn }];
  });
}

function resourceGraph(manifest: ManifestText, graph: GraphData): ResourceGraph & { keys: Map<string, string> } {
  const locate = locator(manifest, graph.nodes, null);
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const keys = new Map<string, string>();
  const nodes: ResourceGraph["nodes"] = [];
  const add = (id: string, name: string, kind: string, extra: { external?: boolean } = {}) => {
    let key = keys.get(id);
    if (key) return key;
    keys.set(id, (key = `n${nodes.length}`));
    nodes.push({ id: key, name, kind, lines: locate(id)?.lines ?? null, ...extra });
    return key;
  };
  const addNode = (id: string) => {
    const node = byId.get(id)!;
    const external = node.ownership === "imported";
    return add(id, node.name || (node.ownership === "inline" ? "(inline)" : node.kind), node.kind, external ? { external } : {});
  };
  const own = graph.nodes.filter((node) => node.ownership !== "imported");
  own.forEach((node) => addNode(node.id));
  const ownIds = new Set(own.map((node) => node.id));

  const rows = new Map(graph.nodes.flatMap((node) => node.rows.map((row) => [row.id, row] as const)));
  const labels = new Map<string, Set<string>>();
  const link = (from: string, to: string, label: string) => {
    const key = `${from} ${to}`;
    if (!labels.has(key)) labels.set(key, new Set());
    if (label) labels.get(key)!.add(label);
  };
  for (const edge of graph.edges) {
    if (!ownIds.has(edge.from)) continue;
    const to = edge.to && byId.has(edge.to) ? addNode(edge.to) : add(`?${edge.toName}`, edge.toName, NOT_SHOWN, { external: true });
    const row = edge.row ? rows.get(edge.row) : undefined;
    link(keys.get(edge.from)!, to, row?.match ? matchLabel(row.match) : (row?.name ?? String(lastField(edge.path))));
  }
  for (const node of own) {
    if (node.ownership !== "inline" || node.owner === undefined || !keys.has(node.owner)) continue;
    link(keys.get(node.owner)!, keys.get(node.id)!, String(lastField(node.ownerSite ?? "")));
  }
  const edges = [...labels].map(([key, names]) => {
    const [from, to] = key.split(" ");
    return { from, to, label: names.size > 2 ? `${names.size} calls` : [...names].join(", ") };
  });
  return { nodes, edges, keys };
}

/** The graph leaving less of the manifest out; resources on a tie. */
export function openingGraph(omittedByResources: number, omittedBySteps: number): "resources" | "steps" {
  return omittedBySteps < omittedByResources ? "steps" : "resources";
}

export function graphsOf(manifest: ManifestText, input: GraphInput): GraphsOfManifest {
  const graph = input.moduleGraph ?? { nodes: [], edges: [] };
  const { keys, ...resources } = resourceGraph(manifest, graph);
  const sections = stepSections(manifest, graph, null, "s");
  Object.values(input.templates ?? {}).forEach((template, index) => {
    const definition = manifest.documents.find((d) => d.name === template.name)?.root;
    if (definition) sections.push(...stepSections(manifest, template.graph, definition, `t${index}-`));
  });
  sections.sort((a, b) => a.lines[0] - b.lines[0]);
  if (sections.length === 0) return { resources, steps: null, open: "resources" };

  // Resources draws no step; steps draws the resources holding a step body and those they call.
  const rowCount = sections.reduce((sum, section) => sum + section.rows.length, 0);
  const shown = new Set(sections.flatMap((s) => [s.title, ...s.rows.flatMap((r) => (r.target ? [r.target] : []))]));
  const outside = graph.nodes.filter(
    (node) => node.ownership !== "root" && node.ownership !== "imported" && keys.has(node.id) && !shown.has(node.name || node.kind),
  );
  return { resources, steps: { sections }, open: openingGraph(rowCount, outside.length) };
}
