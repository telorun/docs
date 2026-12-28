// The preview explores manifests with the checkout's own engine, so a field added in the same
// branch is understood: it is built when `dev` starts.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

/** Builds the language server of a telo checkout and what it is made of; the problem, if any. */
export function buildCheckoutEngine(directory: string): string | null {
  // A tree with no dependencies installed is read with the published engine.
  if (!existsSync(path.join(directory, "node_modules")) || !existsSync(path.join(directory, "packages", "language-server"))) {
    return null;
  }
  console.log(`building the telo engine of ${directory}`);
  const built = spawnSync("pnpm", ["--filter", "@telorun/language-server...", "run", "build"], {
    cwd: directory,
    encoding: "utf8",
    shell: process.platform === "win32",
  });
  if (built.status === 0) return null;
  const output = `${built.stdout ?? ""}${built.stderr ?? ""}`.trim().split("\n").slice(-20).join("\n");
  return `the engine of ${directory} could not be built, so an earlier build or the published one is used:\n${built.error?.message ?? output}`;
}
