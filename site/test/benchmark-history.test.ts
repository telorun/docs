import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import { fetchHistory } from "../app/client/benchmark-data.ts";
import { loadBenchmarkHistory } from "../content/benchmark-history.ts";

test("history is read from its files, and a file that cannot be is named", async (t) => {
  const server = createServer((request, response) => {
    if (request.url === "/comparison.jsonl") return void response.end('{"commit":"abc","bootResults":[],"workloadResults":[]}\n');
    response.statusCode = request.url === "/feature-cost.jsonl" ? 500 : 404;
    response.end();
  });
  t.after(() => server.close());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  assert.deepEqual(await loadBenchmarkHistory(base), {
    comparison: [{ commit: "abc", bootResults: [], workloadResults: [] }],
    features: [],
    failures: ["feature-cost.jsonl: 500"],
  });
  assert.equal(await fetchHistory("absent.jsonl", base), null);
  await assert.rejects(fetchHistory("feature-cost.jsonl", base), /feature-cost\.jsonl: 500/);
});

test("a row with a figure the page reads missing fails its whole file", async (t) => {
  const server = createServer((request, response) => {
    const boot = '{"subject":"telo","coldMs":{"median":1},"warmMs":{}}';
    response.end(request.url === "/comparison.jsonl" ? `{"bootResults":[${boot}],"workloadResults":[]}\n` : "");
  });
  t.after(() => server.close());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  assert.deepEqual(await loadBenchmarkHistory(base), {
    comparison: [],
    features: [],
    failures: ["comparison.jsonl: row 1 has no warmMs.median"],
  });
});

test("a row without a list the page reads fails its whole file", async (t) => {
  const server = createServer((request, response) => {
    const complete = '{"bootResults":[],"workloadResults":[]}\n';
    response.end(request.url === "/comparison.jsonl" ? `${complete}{"bootResults":[]}\n` : '{"feature":"f"}\n');
  });
  t.after(() => server.close());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  assert.deepEqual(await loadBenchmarkHistory(base), {
    comparison: [],
    features: [],
    failures: ["comparison.jsonl: row 2 has no workloadResults list", "feature-cost.jsonl: row 1 has no sizes list"],
  });
});
