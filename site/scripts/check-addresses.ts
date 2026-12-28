// `pnpm run check:addresses`: no address that answered on main may stop answering, and every
// address of the built site answers under Cloudflare's local runtime.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import path from "node:path";

import { listedAddresses, lostAddresses, lostMessage } from "../content/hosting/addresses.ts";
import { requestAll } from "../content/hosting/requests.ts";
import { repositoryRoot, siteDirectory } from "./cli-options.ts";

const START_MILLISECONDS = 120_000;

const read = (file: string) => readFileSync(path.join(repositoryRoot, file), "utf8");
const git = (args: string[]) =>
  execFileSync("git", ["-C", repositoryRoot, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** The commit this tree branched from, or null when the repository has no main yet. */
function mergeBase(): string | null {
  try {
    git(["rev-parse", "--verify", "--quiet", "origin/main"]);
  } catch (error) {
    // Status 1 is "no such ref"; anything else is git failing.
    if ((error as { status?: number }).status === 1) return null;
    throw error;
  }
  return git(["merge-base", "origin/main", "HEAD"]);
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

const output = path.join(siteDirectory, "build", "client");
if (!existsSync(path.join(output, "_redirects"))) {
  console.error("There is no built site in site/build/client: run `pnpm run build` first.");
  process.exit(1);
}

const failures: string[] = [];
const now = listedAddresses(read("navigation.yaml"), read("redirects.yaml"));
const base = mergeBase();
if (base === null) {
  console.log("There is no origin/main yet, so every address is new: they are only requested.");
} else {
  const before = listedAddresses(git(["show", `${base}:navigation.yaml`]), git(["show", `${base}:redirects.yaml`]));
  failures.push(...lostAddresses(before, now).map(lostMessage));
  console.log(`compared ${before.size} addresses of ${base.slice(0, 9)} with ${now.size} of this tree`);
}

const require = createRequire(path.join(siteDirectory, "package.json"));
const wrangler = path.join(path.dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js");
const port = await freePort();
const server = spawn(
  process.execPath,
  [wrangler, "dev", "--config", path.join(repositoryRoot, "wrangler.jsonc"), "--ip", "127.0.0.1", "--port", String(port), "--inspector-port", String(await freePort())],
  { cwd: repositoryRoot, detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_SEND_METRICS: "false" } },
);
let log = "";
server.stdout.on("data", (chunk) => (log += chunk));
server.stderr.on("data", (chunk) => (log += chunk));
const stop = () => {
  // The group: wrangler runs the runtime as a child of its own.
  if (server.exitCode === null) process.kill(-server.pid!, "SIGTERM");
};
process.on("SIGINT", () => {
  stop();
  process.exit(130);
});

try {
  const origin = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + START_MILLISECONDS;
  for (;;) {
    if (server.exitCode !== null) throw new Error(`wrangler dev stopped:\n${log}`);
    try {
      await fetch(origin, { redirect: "manual" });
      break;
    } catch (error) {
      if (Date.now() > deadline) throw new Error(`wrangler dev did not answer: ${(error as Error).message}\n${log}`);
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  const answered = await requestAll(origin, output, now);
  failures.push(...answered.failures);
  console.log(`requested ${answered.count} addresses of the built site`);
} finally {
  stop();
}

for (const failure of failures) console.error(failure);
if (failures.length > 0) process.exit(1);
console.log("every address answers");
