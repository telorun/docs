// What the content build knows about one explorable manifest, and hands the page and its island.
// Types only.

export interface ResourceGraph {
  nodes: { id: string; name: string; kind: string; lines: [number, number] | null; external?: boolean }[];
  edges: { from: string; to: string; label: string }[];
}

export interface StepRow {
  id: string;
  depth: number;
  name: string;
  detail: string;
  /** Set on the first step of a branch. */
  branch: string | null;
  lines: [number, number] | null;
  /** The section of the step's target, when that has steps of its own. */
  section: string | null;
  target: string | null;
}

export interface StepSection {
  id: string;
  title: string;
  kind: string;
  lines: [number, number];
  rows: StepRow[];
}

export interface StepGraph {
  sections: StepSection[];
}

export interface Exploration {
  /** What a selection shows, as HTML. */
  infos: string[];
  /** The info of each selectable name, by its `data-x`. */
  items: number[];
  /** The info of each resource-graph node's kind, by node id. */
  nodeInfo: Record<string, number>;
  resources: ResourceGraph;
  steps: StepGraph | null;
  open: "resources" | "steps";
}
