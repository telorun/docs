// A layered top-down drawing of the resource graph: what refers stands above what it refers to.
import type { ResourceGraph } from "./exploration.ts";

export interface PlacedNode {
  id: string;
  x: number;
  y: number;
}

export interface Layout {
  width: number;
  height: number;
  nodes: Map<string, PlacedNode>;
}

const ROW = 72;
const PER_ROW = 2;
const CHARACTER = 8;

export function layoutGraph(graph: ResourceGraph): Layout {
  const incoming = new Map<string, string[]>(graph.nodes.map((node) => [node.id, []]));
  const outgoing = new Map<string, string[]>(graph.nodes.map((node) => [node.id, []]));
  for (const edge of graph.edges) {
    if (edge.from === edge.to) continue;
    outgoing.get(edge.from)!.push(edge.to);
    incoming.get(edge.to)!.push(edge.from);
  }
  // Longest path from a root; an edge closing a cycle is not followed.
  const depth = new Map<string, number>();
  const stack = new Set<string>();
  const place = (id: string, at: number) => {
    if (stack.has(id) || (depth.get(id) ?? -1) >= at) return;
    depth.set(id, at);
    stack.add(id);
    for (const next of outgoing.get(id)!) place(next, at + 1);
    stack.delete(id);
  };
  const linked = graph.nodes.filter((n) => incoming.get(n.id)!.length + outgoing.get(n.id)!.length > 0);
  for (const node of linked) if (incoming.get(node.id)!.length === 0) place(node.id, 0);
  for (const node of linked) if (!depth.has(node.id)) place(node.id, 0);
  const lowest = Math.max(-1, ...depth.values());
  // A resource nothing connects stands apart, under the rest.
  for (const node of graph.nodes) if (!depth.has(node.id)) depth.set(node.id, lowest + 1);

  const column = Math.min(
    230,
    Math.max(150, ...graph.nodes.map((n) => Math.max(n.name.length, n.kind.length) * CHARACTER + 36)),
  );
  const nodes = new Map<string, PlacedNode>();
  let row = 0;
  for (const level of [...new Set(depth.values())].sort((a, b) => a - b)) {
    const above = (id: string) => {
      const placed = incoming.get(id)!.flatMap((from) => nodes.get(from)?.x ?? []);
      return placed.length ? placed.reduce((a, b) => a + b, 0) / placed.length : Number.MAX_SAFE_INTEGER;
    };
    const members = graph.nodes.filter((n) => depth.get(n.id) === level).sort((a, b) => above(a.id) - above(b.id));
    members.forEach((node, index) => {
      nodes.set(node.id, { id: node.id, x: 16 + (index % PER_ROW) * column, y: 20 + (row + Math.floor(index / PER_ROW)) * ROW });
    });
    row += Math.ceil(members.length / PER_ROW);
  }
  const widest = Math.max(0, ...[...nodes.values()].map((n) => n.x));
  return { width: widest + column, height: Math.max(1, row) * ROW, nodes };
}
