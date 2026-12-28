// docs-server's tests: builds an index from the fixture records, then runs the Node tests and the
// Telo tests against it with the CLI of the telo `sources.yaml` names.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const telo = parse(readFileSync(path.join(server, "..", "sources.yaml"), "utf8")).telo.current;
// The candidate edition is a label: it is checked and warmed with the current release's CLI.
const next = "0.999.0-rc.1";
const work = path.join(server, ".test");
const data = path.join(work, "data");
const cli = path.join(data, "telo", telo, "cli", "node_modules", "@telorun", "cli", "bin", "telo.mjs");

function run(args, env = {}) {
  const result = spawnSync(process.execPath, args, { cwd: server, stdio: "inherit", env: { ...process.env, DOCS_TEST_TELO: telo, ...env } });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

rmSync(path.join(work, "records"), { recursive: true, force: true });
run(["tests/__fixtures__/make-records.ts", path.join(work, "records"), telo, next]);
run([
  "index/build.mjs",
  "--records", path.join(work, "records"),
  "--redirects", "tests/__fixtures__/redirects.yaml",
  "--out", data,
  ...(existsSync(cli) ? ["--cli", `${telo}=${path.join(data, "telo", telo, "cli")}`] : []),
  "--cli", `${next}=${path.join(data, "telo", telo, "cli")}`,
]);
const only = process.argv.slice(2);
const files = readdirSync(path.join(server, "tests"));
if (only.length === 0) run(["--test", ...files.filter((f) => f.endsWith(".test.ts")).map((f) => `tests/${f}`)]);
for (const file of files.filter((f) => f.endsWith(".yaml") && (only.length === 0 || only.some((o) => f.includes(o))))) {
  // A state directory per test: the child applications of one would be orphans in another's.
  const state = path.join(work, "state", file);
  rmSync(state, { recursive: true, force: true });
  run([cli, `tests/${file}`], { DOCS_TEST_DATA: data, TELO_HOST_STATE_DIR: state });
}
