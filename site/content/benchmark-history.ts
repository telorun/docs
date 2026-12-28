// telo's benchmark history, read at build time so the results are part of the page as written.
import {
  HISTORY_BASE,
  fetchHistory,
  type BenchmarkHistory,
  type ComparisonRow,
  type FeatureRow,
} from "../app/client/benchmark-data.ts";
import type { ContentNode } from "../app/page-model.ts";

const WAIT_MILLISECONDS = 30_000;

export async function loadBenchmarkHistory(base = HISTORY_BASE): Promise<BenchmarkHistory> {
  const failures: string[] = [];
  const load = async <T>(name: string): Promise<T[]> => {
    try {
      const rows = await fetchHistory<T>(name, base, AbortSignal.timeout(WAIT_MILLISECONDS));
      if (rows) return rows;
      failures.push(`${name}: 404`);
    } catch (error) {
      const message = (error as Error).message;
      failures.push(message.startsWith(name) ? message : `${name}: ${message}`);
    }
    return [];
  };
  const [comparison, features] = await Promise.all([
    load<ComparisonRow>("comparison.jsonl"),
    load<FeatureRow>("feature-cost.jsonl"),
  ]);
  return { comparison, features, failures: failures.sort() };
}

/** Puts the results on a page that draws them; whether it does. */
export function fillBenchmarks(body: ContentNode[], history: BenchmarkHistory | null): boolean {
  let found = false;
  for (const node of body) {
    if (node.type === "benchmarks") {
      node.results = history;
      found = true;
    } else if (node.type === "element" && node.children) {
      found = fillBenchmarks(node.children, history) || found;
    }
  }
  return found;
}
