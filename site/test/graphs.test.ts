import assert from "node:assert/strict";
import test from "node:test";

import { graphsOf, type GraphData } from "../content/explore/graphs.ts";
import { readManifestText } from "../content/explore/manifest-source.ts";

// Kinds the site has never heard of: a step body is whatever the engine reports as step rows.
const manifest = readManifestText(`kind: Telo.Application
metadata: { name: App }
---
kind: Acme.Pipeline
metadata: { name: flow }
stages:
  - name: check
    when: !cel "ready"
    then:
      - name: send
        call: !ref mail
    otherwise:
      - when: !cel "late"
        then:
          - name: warn
            call: !ref mail
---
kind: Acme.Mailer
metadata: { name: mail }
---
kind: Acme.Server
metadata: { name: web }
`);

const row = (path: string, name: string, extra: object = {}) => ({
  id: `flow#${name}`,
  kind: "step",
  name,
  path,
  depth: path.split("[").length - 2,
  ...extra,
});
const call = { parent: "flow#check", target: "mail", targetNode: "mail", variantLabel: "call" };
const graph = (extraNodes: GraphData["nodes"] = []): GraphData => ({
  nodes: [
    { id: "app", kind: "Telo.Application", name: "App", ownership: "root", rows: [] },
    {
      id: "flow",
      kind: "Acme.Pipeline",
      name: "flow",
      ownership: "named",
      rows: [
        row("stages[0]", "check", { variantLabel: "when/then", predicate: "ready" }),
        // The engine lists a later branch first; the manifest's order is what is drawn.
        row("stages[0].otherwise[0].then[0]", "warn", call),
        row("stages[0].then[0]", "send", call),
      ],
    },
    { id: "mail", kind: "Acme.Mailer", name: "mail", ownership: "named", rows: [] },
    ...extraNodes,
  ],
  edges: [{ from: "flow", to: "mail", toName: "mail", path: "stages[0].then[0].call" }],
});

test("step rows are drawn in the manifest's order, each branch with its condition", () => {
  const { steps } = graphsOf(manifest, { moduleGraph: graph() });
  assert.deepEqual(
    steps!.sections[0].rows.map((r) => [r.name, r.detail, r.branch, r.lines]),
    [
      ["check", "when ready", null, [7, 16]],
      ["send", "calls mail", "then", [10, 11]],
      ["warn", "calls mail", "otherwise late", [15, 16]],
    ],
  );
});

test("a page opens on the graph leaving less out, and on resources on a tie", () => {
  const opens = (outside: number) =>
    graphsOf(manifest, {
      moduleGraph: graph(
        Array.from({ length: outside }, (_, i) => ({
          id: `n${i}`,
          kind: "Acme.Server",
          name: "web",
          ownership: "named",
          rows: [],
        })),
      ),
    }).open;
  // Three steps are what resources leaves out.
  assert.deepEqual([opens(2), opens(3)], ["steps", "resources"]);
});

test("a manifest with no step body has no steps graph", () => {
  const none = graph();
  none.nodes[1].rows = [];
  const { steps, open, resources } = graphsOf(manifest, { moduleGraph: none });
  assert.deepEqual([steps, open, resources.edges.length], [null, "resources", 1]);
});
