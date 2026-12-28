// `pnpm run build [--source name=directory]`: the static site, in site/build/client.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

import { loadBenchmarkHistory } from "../content/benchmark-history.ts";
import { writeSearchIndex } from "../content/search/index.ts";
import { buildSite } from "../content/site-build.ts";
import { readPins, selectSources } from "../content/sources.ts";
import { clientBuild } from "./client-bundle.ts";
import { repositoryRoot, siteDirectory, sourceOverrides, workingDirectory } from "./cli-options.ts";
import { problemLine } from "./problem-lines.ts";
import { writeStaticOutput } from "./static-output.ts";

const choices = selectSources({
  mode: "build",
  overrides: sourceOverrides(process.argv.slice(2)),
  pins: readPins(repositoryRoot),
  repositoryRoot,
  workingDirectory,
});
const dataDirectory = path.join(repositoryRoot, ".cache", "site-data");
const benchmarks = await loadBenchmarkHistory();
const site = await buildSite({ repositoryRoot, choices, dataDirectory, mode: "build", benchmarks: () => benchmarks });

for (const problem of site.problems) console.log(problemLine(problem));
const errors = site.problems.filter((p) => p.severity === "error").length;
const warnings = site.problems.length - errors;
if (errors > 0) {
  console.error(`build failed: ${errors} error(s), ${warnings} warning(s)`);
  process.exit(1);
}

const require = createRequire(path.join(siteDirectory, "package.json"));
const reactRouter = path.join(path.dirname(require.resolve("@react-router/dev/package.json")), "bin.js");
const rendered = spawnSync(process.execPath, [reactRouter, "build", "--logLevel", "warn"], {
  cwd: siteDirectory,
  stdio: "inherit",
  env: { ...process.env, NODE_ENV: "production", DOCS_DATA: dataDirectory },
});
if (rendered.status !== 0) {
  console.error("build failed: the pages could not be rendered");
  process.exit(1);
}
const output = path.join(siteDirectory, "build", "client");
writeStaticOutput(output, path.join(dataDirectory, "static"));
await clientBuild(path.join(output, "client"), false);
for (const { base, records } of site.search) await writeSearchIndex(records, path.join(output, base, "pagefind"));
console.log(
  `built ${site.pageCount} pages from the sources, ${site.addresses.length} addresses in all, into site/build/client (${warnings} warning(s))`,
);
