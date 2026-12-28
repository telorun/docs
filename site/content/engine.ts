// A release's analyzer, CEL catalog and language server: the checkout's built ones, else the
// published packages.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

// The exports are the release's; this repository compiles against none of them.
export type Analyzer = any;
export type Templating = any;

export interface Engine {
  analyzer: Analyzer;
  templating: Templating;
}

const PACKAGES = ["analyzer", "templating"] as const;

function builtInCheckout(directory: string): string[] | null {
  const entries = PACKAGES.map((name) => path.join(directory, name, "nodejs", "dist", "index.js"));
  return entries.every(existsSync) ? entries : null;
}

/** Installs the packages into `directory` once, whole or not at all. */
function installed(directory: string, label: string, packages: string[]): string {
  if (!existsSync(directory)) {
    const partial = `${directory}.partial-${process.pid}`;
    mkdirSync(partial, { recursive: true });
    console.log(`installing the ${label}`);
    try {
      execFileSync(
        "npm",
        ["install", "--prefix", partial, "--ignore-scripts", "--no-audit", "--no-fund", "--loglevel=error", ...packages],
        { stdio: ["ignore", "ignore", "inherit"] },
      );
      renameSync(partial, directory);
    } finally {
      rmSync(partial, { recursive: true, force: true });
    }
  }
  return directory;
}

function publishedEntries(version: string, cacheDirectory: string): string[] {
  const directory = installed(
    path.join(cacheDirectory, "engine", version),
    `telo ${version} engine`,
    PACKAGES.map((name) => `@telorun/${name}@${version}`),
  );
  const require = createRequire(path.join(directory, "package.json"));
  return PACKAGES.map((name) => {
    const root = path.join(directory, "node_modules", "@telorun", name);
    return require.resolve(path.join(root, "dist", "index.js"));
  });
}

/** The editor protocol generation the site speaks. */
const EDITOR_PROTOCOL = 3;

export interface LanguageServerModule {
  /** `serve(port)` of the version's `language-server.mjs`. */
  serve(port: unknown): void;
  from: string;
}

/** The version's language server, the one editors load for it. */
export async function loadLanguageServer(options: {
  checkout: string | null;
  version: string;
  cacheDirectory: string;
}): Promise<LanguageServerModule> {
  const checkout = options.checkout ? path.join(options.checkout, "packages", "language-server") : null;
  const built = checkout && existsSync(path.join(checkout, "dist", "language-server.mjs")) ? checkout : null;
  const root =
    built ??
    path.join(
      installed(path.join(options.cacheDirectory, "language-server", options.version), `telo ${options.version} language server`, [
        `@telorun/language-server@${options.version}`,
      ]),
      "node_modules",
      "@telorun",
      "language-server",
    );
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { teloEditorProtocol?: number };
  if (manifest.teloEditorProtocol !== EDITOR_PROTOCOL) {
    throw new Error(
      `telo ${options.version}'s language server speaks editor protocol ${manifest.teloEditorProtocol}; the site speaks ${EDITOR_PROTOCOL}`,
    );
  }
  const module = (await import(pathToFileURL(path.join(root, "dist", "language-server.mjs")).href)) as {
    serve(port: unknown): void;
  };
  return { serve: module.serve, from: built ? "the checkout's build" : `published ${options.version}` };
}

export async function loadEngine(options: {
  /** A checkout to prefer, or null for a pinned release. */
  checkout: string | null;
  version: string;
  cacheDirectory: string;
}): Promise<Engine> {
  const built = options.checkout ? builtInCheckout(options.checkout) : null;
  const entries = built ?? publishedEntries(options.version, options.cacheDirectory);
  const [analyzer, templating] = await Promise.all(entries.map((entry) => import(pathToFileURL(entry).href)));
  return { analyzer, templating };
}
