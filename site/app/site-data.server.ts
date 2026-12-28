// Reads what the content build wrote into the data directory.
import { readFileSync } from "node:fs";
import path from "node:path";

import type { ViewData } from "./page-model.ts";
import { viewFileName } from "./view-file.ts";

function dataDirectory(): string {
  const directory = process.env.DOCS_DATA;
  if (!directory) throw new Error("DOCS_DATA is not set: run the site through `pnpm run dev` or `pnpm run build`.");
  return directory;
}

export function readPrerenderPaths(): string[] {
  return JSON.parse(readFileSync(path.join(dataDirectory(), "paths.json"), "utf8"));
}

/** The view at `address`, or null when the site has nothing there. */
export function readView(address: string): ViewData | null {
  try {
    return JSON.parse(readFileSync(path.join(dataDirectory(), "views", viewFileName(address)), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** Why the last `dev` rebuild failed, while it keeps serving the one before. */
export function readBuildFailure(): string | null {
  try {
    return readFileSync(path.join(dataDirectory(), "dev-error.txt"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
