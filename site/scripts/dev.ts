// `pnpm run dev [--source name=directory] [--port n]`: the site on http://localhost:4000, rebuilt on save.
// It never stops on a problem: each is a line here and a banner on its page.
import { spawn } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { BenchmarkHistory } from "../app/client/benchmark-data.ts";
import { askServer } from "../content/assistant-address.ts";
import { loadBenchmarkHistory } from "../content/benchmark-history.ts";
import { checkoutState } from "../content/changed-pages.ts";
import { buildCheckoutEngine } from "../content/checkout-engine.ts";
import { buildSite, type SiteBuild } from "../content/site-build.ts";
import { git, isCheckout } from "../content/source-tree.ts";
import { readPins, selectSources, SOURCE_NAMES, SOURCE_REPOSITORIES } from "../content/sources.ts";
import { portOption, repositoryRoot, siteDirectory, sourceOverrides, workingDirectory } from "./cli-options.ts";
import { answersProxy } from "./dev-answers.ts";
import { loopbackOnly } from "./dev-host-guard.ts";
import { redirects } from "./dev-redirects.ts";
import { createDevSearch } from "./dev-search.ts";
import { staticFiles } from "./dev-static-files.ts";
import { problemLine } from "./problem-lines.ts";

const DEFAULT_PORT = 4000;
const POLL_MILLISECONDS = 700;

const { port: PORT, rest } = portOption(process.argv.slice(2), DEFAULT_PORT);
const overrides = sourceOverrides(rest);
// A second preview, on another port, has directories of its own.
const cacheOf = (name: string) =>
  path.join(repositoryRoot, ".cache", PORT === DEFAULT_PORT ? name : `${name}-${PORT}`);
const dataDirectory = cacheOf("site-data-dev");
const selected = () =>
  selectSources({ mode: "dev", overrides, pins: readPins(repositoryRoot), repositoryRoot, workingDirectory });

function printSources(): void {
  const choices = selected();
  const rows = SOURCE_NAMES.map((name) => {
    const choice = choices[name];
    if (choice.kind === "pin") {
      const label = name === "telo" ? choice.version : `${SOURCE_REPOSITORIES[name].release} ${choice.version}`;
      return [name, label, "released", ""];
    }
    const state = checkoutState(choice.directory);
    const shown = path.relative(workingDirectory, choice.directory) || ".";
    if (!state) return [name, shown, "directory", ""];
    const changes = state.uncommitted === 1 ? "1 uncommitted change" : `${state.uncommitted} uncommitted changes`;
    return [name, shown, state.branch, state.uncommitted ? changes : "clean"];
  });
  const widths = [0, 1, 2].map((column) => Math.max(...rows.map((row) => row[column].length)) + 2);
  for (const row of rows) {
    console.log(row.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join("").trimEnd());
  }
}

const printed = new Set<string>();
function announce(site: SiteBuild): void {
  const lines = [
    ...site.problems.map(problemLine),
    ...site.unlisted.map(
      (page) =>
        `new      ${page.file} is not in navigation.yaml yet; open it at http://localhost:${PORT}${page.address}`,
    ),
  ];
  for (const line of lines) if (!printed.has(line)) console.log(line);
  printed.clear();
  for (const line of lines) printed.add(line);
}

/** Changes when a watched file, the navigation or a checkout's file list does. */
function fingerprint(watched: string[]): string {
  const files = [...watched, ...["navigation.yaml", "redirects.yaml", "sources.yaml"].map((f) => path.join(repositoryRoot, f))];
  const stamps = files.map((file) => {
    try {
      return `${file}:${statSync(file).mtimeMs}`;
    } catch {
      return `${file}:gone`;
    }
  });
  for (const choice of Object.values(selected())) {
    if (choice.kind === "directory" && isCheckout(choice.directory)) {
      // The status alone does not move when an already edited file is saved again.
      const status = git(choice.directory, ["status", "--porcelain", "-uall", "--no-renames"]);
      for (const line of status.split("\n").filter(Boolean)) {
        const file = statSync(path.join(choice.directory, line.slice(3)), { throwIfNoEntry: false });
        stamps.push(`${line}:${file?.mtimeMs}`);
      }
      stamps.push(git(choice.directory, ["rev-parse", "HEAD"]));
    }
  }
  return stamps.join("\n");
}

// Fetched once the preview listens; arriving after the pages is one more rebuild.
let benchmarks: BenchmarkHistory | null = null;
let builtWith: BenchmarkHistory | null = null;
const build = () => {
  builtWith = benchmarks;
  const read = () => (builtWith = benchmarks);
  return buildSite({ repositoryRoot, choices: selected(), dataDirectory, mode: "dev", benchmarks: read });
};

printSources();
const telo = selected().telo;
const engineProblem = telo.kind === "directory" ? buildCheckoutEngine(telo.directory) : null;
if (engineProblem) console.log(`error    ${engineProblem}`);
// The pages' scripts, rebuilt as they are edited.
const clientDirectory = cacheOf("client-dev");
const bundler = spawn(process.execPath, [path.join(siteDirectory, "scripts", "client-bundle.ts"), clientDirectory], {
  stdio: "inherit",
});
bundler.on("exit", (code) => {
  if (code !== 0) console.log(`error    the pages' scripts are not being built (exit ${code})`);
});
process.on("exit", () => bundler.kill());
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(0));
process.env.DOCS_DEV = "1";
process.env.DOCS_DATA = dataDirectory;

let site: SiteBuild = { problems: [], addresses: [], pageCount: 0, unlisted: [], watched: [], search: [] };
let lastFailure = "";

/** A build that cannot run at all (a file that does not parse) is a line here and a banner. */
function failed(error: unknown): void {
  const message = (error as Error).message;
  if (message !== lastFailure) console.log(`error    ${message}`);
  lastFailure = message;
  mkdirSync(dataDirectory, { recursive: true });
  writeFileSync(path.join(dataDirectory, "dev-error.txt"), message);
}

// What was saved while the first build ran may not be in it, so it is built again.
const beforeFirstBuild = fingerprint([]);
try {
  site = await build();
} catch (error) {
  failed(error);
}
let seen = fingerprint([]) === beforeFirstBuild ? fingerprint(site.watched) : "";

const search = createDevSearch(cacheOf("search-dev"), (line) => console.log(line));

process.chdir(siteDirectory);
const { createServer } = await import("vite");
const server = await createServer({
  root: siteDirectory,
  logLevel: "warn",
  ...(PORT === DEFAULT_PORT ? {} : { cacheDir: cacheOf("vite-dev") }),
  server: { port: PORT, strictPort: true },
  plugins: [
    {
      name: "docs-static-files",
      configureServer(vite) {
        // First, so nothing answers a request made under another name.
        vite.middlewares.use(loopbackOnly);
        const ask = askServer(process.env.ASK_URL);
        if (ask !== null) vite.middlewares.use(answersProxy(ask, (line) => console.log(line)));
        vite.middlewares.use(redirects(dataDirectory));
        vite.middlewares.use(staticFiles({ clientDirectory, dataDirectory, search }));
      },
    },
  ],
});
await server.listen();
// Not before the builds above: they block the process, and the fetch's timeout would run out in them.
void loadBenchmarkHistory().then((history) => (benchmarks = history));
console.log(`http://localhost:${PORT}\n`);
announce(site);
search.update(site.search);

async function poll(): Promise<void> {
  try {
    const now = fingerprint(site.watched);
    if (now !== seen || benchmarks !== builtWith) {
      seen = now;
      const watched = site.watched;
      site = await build();
      // A save made while the build ran leaves `seen` behind, and the next poll builds it.
      if (fingerprint(watched) === now) seen = fingerprint(site.watched);
      lastFailure = "";
      announce(site);
      search.update(site.search);
      server.ws.send({ type: "full-reload" });
    }
  } catch (error) {
    // The last good build keeps serving until the file that broke it is saved again.
    failed(error);
    server.ws.send({ type: "full-reload" });
  }
  setTimeout(poll, POLL_MILLISECONDS);
}
setTimeout(poll, POLL_MILLISECONDS);
