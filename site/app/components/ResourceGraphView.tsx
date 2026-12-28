import type * as React from "react";

import type { ResourceGraph } from "../exploration.ts";
import { layoutGraph } from "../graph-layout.ts";

export function ResourceGraphView(props: {
  graph: ResourceGraph;
  selected: string | null;
  onSelect?: (id: string) => void;
}) {
  const { graph, selected, onSelect } = props;
  const layout = layoutGraph(graph);
  const names = new Map(graph.nodes.map((node) => [node.id, node.name]));
  const activate = (id: string) =>
    onSelect
      ? {
          role: "button",
          tabIndex: 0,
          "aria-pressed": selected === id,
          onClick: () => onSelect(id),
          onKeyDown: (event: React.KeyboardEvent) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            onSelect(id);
          },
        }
      : {};
  return (
    <svg
      className="resource-graph"
      width={layout.width}
      height={layout.height}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      role="group"
      aria-label="Resources and what each refers to"
    >
      {graph.edges.map((edge) => {
        const from = layout.nodes.get(edge.from)!;
        const to = layout.nodes.get(edge.to)!;
        const bend = from.x === to.x && to.y - from.y > 72 ? -14 : 0;
        const d = `M${from.x} ${from.y + 9}C${from.x + bend} ${(from.y + to.y) / 2} ${to.x + bend} ${(from.y + to.y) / 2} ${to.x} ${to.y - 9}`;
        const on = selected === edge.from || selected === edge.to;
        return (
          <path key={`${edge.from} ${edge.to}`} d={d} className={on ? "edge on" : "edge"}>
            <title>{`${names.get(edge.from)} to ${names.get(edge.to)}${edge.label ? `: ${edge.label}` : ""}`}</title>
          </path>
        );
      })}
      {graph.edges.map((edge) => {
        const to = layout.nodes.get(edge.to)!;
        return (
          edge.label && (
            <text key={`${edge.from} ${edge.to}`} className="edge-label" x={to.x + 8} y={to.y - 20}>
              {edge.label.length > 24 ? `${edge.label.slice(0, 23)}…` : edge.label}
            </text>
          )
        );
      })}
      {graph.nodes.map((node) => {
        const { x, y } = layout.nodes.get(node.id)!;
        return (
          <g
            key={node.id}
            className={`node${selected === node.id ? " on" : ""}${node.external ? " external" : ""}`}
            aria-label={`${node.name} ${node.kind}`}
            {...activate(node.id)}
          >
            <circle cx={x} cy={y} r={8} />
            <text x={x + 16} y={y + 1}>
              {node.name}
            </text>{" "}
            <text className="kind" x={x + 16} y={y + 16}>
              {node.kind}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
