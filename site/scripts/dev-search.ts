// The preview's search index, made again after each rebuild and apart from it, so neither the server
// nor a save waits for it.
import { rmSync } from "node:fs";
import path from "node:path";

import { writeSearchIndex } from "../content/search/index.ts";
import type { SiteBuild } from "../content/site-build.ts";

/** A burst of saves is indexed once. */
const QUIET_MILLISECONDS = 500;

export interface DevSearch {
  /** Where the index of each edition is, at `<base>/pagefind`. */
  directory: string;
  /** Null when the index matches the last build; else why it cannot be searched yet. */
  pending(): { failure: string | null } | null;
  update(search: SiteBuild["search"]): void;
}

export function createDevSearch(directory: string, log: (line: string) => void): DevSearch {
  rmSync(directory, { recursive: true, force: true });
  let latest: SiteBuild["search"] = [];
  let state: { failure: string | null } | null = { failure: null };
  let timer: NodeJS.Timeout | undefined;
  let running = false;

  async function index(): Promise<void> {
    if (running) return;
    running = true;
    const search = latest;
    const started = performance.now();
    let failure: string | null = null;
    try {
      for (const { base, records } of search) await writeSearchIndex(records, path.join(directory, base, "pagefind"));
    } catch (error) {
      failure = (error as Error).message;
      log(`error    ${failure}`);
    }
    running = false;
    // A build that landed meanwhile is indexed next.
    if (search !== latest) return void index();
    state = failure === null ? null : { failure };
    const count = search.reduce((sum, edition) => sum + edition.records.length, 0);
    if (failure === null) log(`search   indexed ${count} records in ${((performance.now() - started) / 1000).toFixed(1)} s`);
  }

  return {
    directory,
    pending: () => state,
    update(search) {
      latest = search;
      state = { failure: null };
      clearTimeout(timer);
      timer = setTimeout(() => void index(), QUIET_MILLISECONDS);
    },
  };
}
