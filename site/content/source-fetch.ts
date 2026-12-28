// A pinned release as a local clone: full history (for last-changed dates), blobs of the tag only.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

import { SOURCE_REPOSITORIES, type SourceName } from "./sources.ts";

export function fetchPinnedSource(name: SourceName, version: string, cacheDirectory: string): string {
  const repository = SOURCE_REPOSITORIES[name];
  const directory = path.join(cacheDirectory, "sources", `${name}-${version}`);
  if (existsSync(directory)) return directory;
  const partial = `${directory}.partial-${process.pid}`;
  mkdirSync(path.dirname(directory), { recursive: true });
  console.log(`fetching ${name} ${repository.tag(version)} from ${repository.url}`);
  try {
    execFileSync(
      "git",
      ["-c", "advice.detachedHead=false", "clone", "--quiet", "--filter=blob:none", "--single-branch",
        "--branch", repository.tag(version), `${repository.url}.git`, partial],
      { stdio: ["ignore", "inherit", "inherit"] },
    );
    renameSync(partial, directory);
  } finally {
    rmSync(partial, { recursive: true, force: true });
  }
  return directory;
}
