// Draws the results again from the newest run, over the ones the page was built with.
import { createRoot } from "react-dom/client";

import { BenchmarkResults } from "../components/BenchmarkResults.tsx";
import { fetchHistory, type ComparisonRow, type FeatureRow } from "./benchmark-data.ts";

export async function mount(element: HTMLElement): Promise<void> {
  let comparison: ComparisonRow[] | null;
  let features: FeatureRow[] | null;
  try {
    [comparison, features] = await Promise.all([
      fetchHistory<ComparisonRow>("comparison.jsonl"),
      fetchHistory<FeatureRow>("feature-cost.jsonl"),
    ]);
  } catch (error) {
    // Said above what the build holds, which stays.
    const notice = document.createElement("p");
    notice.setAttribute("role", "alert");
    notice.textContent = `The newest results could not be read: ${(error as Error).message}`;
    element.prepend(notice);
    throw error;
  }
  // A file that is not there yet leaves the page as built.
  if (!comparison || !features) return;
  createRoot(element).render(<BenchmarkResults history={{ comparison, features, failures: [] }} />);
}
