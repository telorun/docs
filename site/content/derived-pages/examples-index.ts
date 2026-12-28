// The examples index, rendered from a release's `examples/`. Ported from telo's site; goes away
// once telo commits the page.
import path from "node:path";
import { parseAllDocuments } from "yaml";

import type { Analyzer } from "../engine.ts";
import type { SourceTree } from "../source-tree.ts";

// The binding's shape is the release's, not this repository's.
type ArgBinding = any;

interface Build {
  tree: SourceTree;
  analyzer: Analyzer;
  warn(message: string): void;
  blobBase: string;
  rawBase: string;
}

const STUDIO_BASE = "https://studio.telo.run";

interface EnvBinding {
  envKey: string;
  value: string;
}

interface ExampleEntry {
  file: string;
  name: string;
  description: string | null;
  /** Env keys bound by required `variables:` / `secrets:` on the application
   * doc, with synthesized placeholder values. Rendered as a `KEY=val …`
   * prefix on the `telo <url>` line so the docs show a runnable command. */
  envBindings: EnvBinding[];
  /** Every command-line argument the application accepts, in the notation its
   *  `--help` prints — rendered as a comment above the command. */
  synopsis: string;
  /** Arguments appended to the `telo <url>` line: every `arg:` entry that
   *  declares `examples:`. */
  argTokens: string[];
  /** `metadata.categories`, shown as the example's labels. */
  categories: string[];
  /** The README's H1, else `metadata.name` while the example has no README. */
  title: string;
  /** The example's own `tests/*.yaml`, each an application of its own. */
  tests: ExampleEntry[];
  /** `README.md` beside the entry point, when the example has a walkthrough. */
  readme: string | null;
}

function readExampleMetadata(build: Build, file: string): ExampleEntry | null {
  const docs = parseAllDocuments(build.tree.read(file), { logLevel: "silent" });
  for (const doc of docs) {
    if (doc.errors.length > 0) continue;
    const value = doc.toJS();
    if (
      value &&
      typeof value === "object" &&
      typeof value.kind === "string" &&
      (value.kind === "Telo.Application" || value.kind === "Telo.Library")
    ) {
      const metadata = value.metadata ?? {};
      const name =
        typeof metadata.name === "string" ? metadata.name : path.posix.basename(file, ".yaml");
      const description =
        typeof metadata.description === "string" ? metadata.description.trim() : null;
      const { tokens: argTokens, shown } = collectArgTokens(build, value);
      const envBindings = [
        ...collectEnvBindings(value.variables, "variable", shown),
        ...collectEnvBindings(value.secrets, "secret", shown),
      ];
      const synopsis = value.kind === "Telo.Application" ? build.analyzer.renderArgumentSynopsis(value) : "";
      const categories = Array.isArray(metadata.categories)
        ? metadata.categories.filter((c: unknown): c is string => typeof c === "string")
        : [];
      return {
        file,
        name,
        description,
        envBindings,
        synopsis,
        argTokens,
        categories,
        title: name,
        tests: [],
        readme: null,
      };
    }
  }
  return null;
}

type BindingKind = "variable" | "secret";

/** Walk a `variables:` or `secrets:` block on the application/library doc and
 * pull out every entry that binds to an env var. Entries with a `default:`
 * are skipped — the manifest already has a fallback, so the docs don't need
 * to ask the reader to set them. */
function collectEnvBindings(
  block: unknown,
  kind: BindingKind,
  shownAsArgument: ReadonlySet<unknown>,
): EnvBinding[] {
  if (!block || typeof block !== "object" || Array.isArray(block)) return [];
  const out: EnvBinding[] = [];
  for (const raw of Object.values(block as Record<string, unknown>)) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    if (shownAsArgument.has(raw)) continue;
    const spec = raw as Record<string, unknown>;
    const envKey = typeof spec.env === "string" ? spec.env : null;
    if (!envKey) continue;
    if (spec.default !== undefined) continue;
    out.push({ envKey, value: placeholderValue(kind, envKey, spec) });
  }
  return out;
}

/**
 * The arguments to append to an example's command: every `arg:` entry that
 * declares `examples:` — which is how an author chooses what the docs
 * demonstrate. (An entry only the command line could supply needs a default, so
 * none is required to run.) A position is shown only with every position before
 * it, so the command stays one the application accepts. `shown` names the
 * entries rendered here, so the env prefix does not supply them twice.
 */
function collectArgTokens(build: Build, doc: Record<string, unknown>): {
  tokens: string[];
  shown: Set<unknown>;
} {
  if (doc.kind !== "Telo.Application") return { tokens: [], shown: new Set() };
  const specOf = (binding: ArgBinding): Record<string, unknown> =>
    ((doc[binding.block] as Record<string, Record<string, unknown>>)[binding.name] ?? {});
  const wanted = (spec: Record<string, unknown>) => Array.isArray(spec.examples);

  const bindings: ArgBinding[] = build.analyzer.readApplicationArguments(doc).bindings;
  const positions = bindings.filter((b) => b.form === "position");
  const lastWanted = positions.map((b) => wanted(specOf(b))).lastIndexOf(true);
  const tokens: string[] = [];
  const shown = new Set<unknown>();
  for (const binding of bindings) {
    const spec = specOf(binding);
    const include =
      binding.form === "position" ? binding.position <= lastWanted : wanted(spec);
    if (!include) continue;
    shown.add(spec);
    const values = exampleValues(binding, spec);
    if (binding.form === "position") {
      tokens.push(...values);
    } else if (binding.valueType === "boolean") {
      tokens.push(values[0] === "false" ? `--no-${binding.flag}` : `--${binding.flag}`);
    } else {
      for (const value of values) tokens.push(`--${binding.flag}`, value);
    }
  }
  return { tokens: tokens.map(argQuote), shown };
}

/** The value(s) one binding shows: its `examples[0]` (every element, for an
 *  array), else the same placeholder an env binding would get. */
function exampleValues(binding: ArgBinding, spec: Record<string, unknown>): string[] {
  const example = Array.isArray(spec.examples) ? spec.examples[0] : undefined;
  const scalar = (v: unknown) =>
    typeof v === "string" || typeof v === "number" || typeof v === "boolean";
  if (Array.isArray(example) && binding.repeated) return example.filter(scalar).map(String);
  if (scalar(example)) return [String(example)];
  const key = binding.block === "ports" ? "PORT" : binding.name.toUpperCase();
  const type = binding.block === "ports" ? "integer" : binding.valueType;
  return [placeholderValue("variable", key, { ...spec, type, examples: undefined })];
}

/** A token that needs no quoting stays bare, so the command reads the way a
 *  person would type it. */
function argQuote(value: string): string {
  return /^[A-Za-z0-9._/:@%+=,-]+$/.test(value) ? value : shellQuote(value);
}

/** Pick a placeholder value for an env-bound variable/secret. Order of
 * preference: schema `examples[0]` → type-based defaults → string heuristics
 * keyed off the env name so common shapes (URLs, ports, API keys) render
 * sensibly. Secrets get clearly-fake values so the docs never imply a real
 * credential. */
function placeholderValue(
  kind: BindingKind,
  envKey: string,
  spec: Record<string, unknown>,
): string {
  const examples = Array.isArray(spec.examples) ? spec.examples : null;
  if (examples && examples.length > 0) {
    const first = examples[0];
    if (typeof first === "string" || typeof first === "number" || typeof first === "boolean") {
      return String(first);
    }
  }
  const type = typeof spec.type === "string" ? spec.type : "string";
  if (type === "integer") return "42";
  if (type === "number") return "3.14";
  if (type === "boolean") return "true";
  if (type === "object") return "{}";
  if (type === "array") return "[]";
  const key = envKey.toUpperCase();
  if (kind === "secret") {
    if (key.includes("OPENAI")) return "sk-your-openai-key";
    if (key.includes("STRIPE")) return "sk_test_your_stripe_key";
    return "your-secret-value";
  }
  if (key.includes("URL")) return "https://api.example.com";
  if (key.includes("HOST")) return "localhost";
  if (key.includes("PORT")) return "8080";
  if (key.endsWith("_KEY") || key.endsWith("_TOKEN") || key.endsWith("_ID")) {
    return "your-" + envKey.toLowerCase().replace(/_/g, "-") + "-value";
  }
  return "example-value";
}

/** Numeric and boolean literals can be left bare in `KEY=val cmd` form;
 * everything else gets single-quoted so values containing spaces, URLs with
 * `&`, JSON literals like `{}`/`[]`, etc. survive the shell unchanged. */
function shellQuote(value: string): string {
  if (/^-?\d+(\.\d+)?$/.test(value) || value === "true" || value === "false") return value;
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function formatEnvPrefix(bindings: ReadonlyArray<EnvBinding>): string {
  if (bindings.length === 0) return "";
  return bindings.map((b) => `${b.envKey}=${shellQuote(b.value)}`).join(" ") + " ";
}

/** Flat scan: every `*.yaml` directly inside an example's `tests/`. */
function scanTests(build: Build, directory: string): ExampleEntry[] {
  return [...build.tree.files]
    .filter((file) => file.startsWith(`${directory}/`) && file.endsWith(".yaml"))
    .filter((file) => !file.slice(directory.length + 1).includes("/"))
    .sort()
    .flatMap((file) => readExampleMetadata(build, file) ?? []);
}

/** The first `# ` heading outside a fence. */
function readmeTitle(readme: string): string | null {
  let fence = false;
  for (const line of readme.split("\n")) {
    if (/^\s{0,3}(`{3,}|~{3,})/.test(line)) fence = !fence;
    else if (!fence) {
      const match = /^# +(.+?)\s*$/.exec(line);
      if (match) return match[1];
    }
  }
  return null;
}

/** Null for an example the catalog names and the tree does not hold: the index leaves it out. */
function readExample(build: Build, name: string): ExampleEntry | null {
  const manifest = `examples/${name}/telo.yaml`;
  const entry = build.tree.files.has(manifest) ? readExampleMetadata(build, manifest) : null;
  if (!entry) {
    build.warn(`examples/examples.json lists "${name}", which holds no application or library`);
    return null;
  }
  entry.tests = scanTests(build, `examples/${name}/tests`);
  const readme = `examples/${name}/README.md`;
  if (build.tree.files.has(readme)) {
    entry.readme = readme;
    entry.title = readmeTitle(build.tree.read(readme)) ?? entry.title;
  }
  return entry;
}

/**
 * A description is CommonMark, where an indented block cannot interrupt a
 * paragraph — so the `Run, then:` + indented command a manifest description
 * carries would render as one run-on paragraph. Each such block becomes a
 * fenced one; indented continuation lines of a list item are left alone.
 */
function fenceIndentedBlocks(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  const indented = (line: string | undefined) => line !== undefined && /^ {4}/.test(line);
  let inList = false;
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    if (indented(line) && !inList) {
      const block: string[] = [];
      while (
        i < lines.length &&
        (indented(lines[i]) || (lines[i].trim() === "" && indented(lines[i + 1])))
      ) {
        block.push(lines[i].slice(4));
        i++;
      }
      if (out.length > 0 && out[out.length - 1].trim() !== "") out.push("");
      out.push("```sh", ...block, "```");
      if (i < lines.length && lines[i].trim() !== "") out.push("");
      continue;
    }
    if (line.trim() === "") inList = false;
    else if (/^\s*([-*+·]|\d+[.)])\s/.test(line)) inList = true;
    else if (!/^\s/.test(line)) inList = false;
    out.push(line);
    i++;
  }
  return out.join("\n");
}

function firstParagraph(text: string): string {
  return text.split(/\n\s*\n/)[0];
}

function renderCommand(entry: ExampleEntry, rel: string, sourceUrl: string): string[] {
  const lines = [`\`\`\`sh title="${rel}"`];
  if (entry.synopsis) lines.push(`# telo <url> ${entry.synopsis}`);
  const args = entry.argTokens.length > 0 ? ` ${entry.argTokens.join(" ")}` : "";
  lines.push(`${formatEnvPrefix(entry.envBindings)}telo ${sourceUrl}${args}`);
  lines.push(`\`\`\``);
  return lines;
}

function renderTests(build: Build, tests: ReadonlyArray<ExampleEntry>): string[] {
  const lines = [
    "**Tests** — each test is an application of its own, runnable by URL like the example:",
    "",
  ];
  for (const test of tests) {
    const rel = test.file.slice("examples/".length);
    const summary = test.description
      ? ` — ${fenceIndentedBlocks(firstParagraph(test.description))}`
      : "";
    lines.push(`**[${test.name}](${build.blobBase}/${rel})**${summary}`, "");
    lines.push(...renderCommand(test, rel, `${build.rawBase}/${rel}`), "");
  }
  return lines;
}

function renderEntry(build: Build, entry: ExampleEntry): string {
  const rel = entry.file.slice("examples/".length);
  const sourceUrl = `${build.rawBase}/${rel}`;
  const blobUrl = `${build.blobBase}/${rel}`;
  const studioUrl = `${STUDIO_BASE}/?open=${encodeURIComponent(sourceUrl)}`;
  const lines = [`### ${entry.title}`, ""];
  if (entry.categories.length > 0) {
    lines.push(`Labels: ${entry.categories.map((c) => `\`${c}\``).join(" · ")}`, "");
  }
  if (entry.description) {
    lines.push(fenceIndentedBlocks(firstParagraph(entry.description)), "");
  }
  lines.push(...renderCommand(entry, rel, sourceUrl));
  const links = [
    `[Open in Telo Studio →](${studioUrl})`,
    `[View \`${rel}\` on GitHub →](${blobUrl})`,
  ];
  if (entry.readme) {
    links.push(`[Read the walkthrough →](${build.blobBase}/${entry.readme.slice("examples/".length)})`);
  }
  lines.push("", links.join(" · "), "");
  if (entry.tests.length > 0) lines.push(...renderTests(build, entry.tests));
  return lines.join("\n");
}

/** A committed index names `main` in its raw and Studio URLs: it cannot know its release's tag. */
export function atReleaseTag(text: string, tag: string): string {
  return text
    .replaceAll("/refs/heads/main/examples/", `/refs/tags/${tag}/examples/`)
    .replaceAll("%2Frefs%2Fheads%2Fmain%2Fexamples%2F", `%2Frefs%2Ftags%2F${encodeURIComponent(tag)}%2Fexamples%2F`);
}

export function renderExamplesIndex(options: {
  tree: SourceTree;
  analyzer: Analyzer;
  /** The release the example links point at. */
  tag: string;
  warn(message: string): void;
}): string {
  const build: Build = {
    ...options,
    blobBase: `https://github.com/telorun/telo/blob/${options.tag}/examples`,
    rawBase: `https://raw.githubusercontent.com/telorun/telo/refs/tags/${options.tag}/examples`,
  };
  const catalog = JSON.parse(build.tree.read("examples/examples.json")) as {
    tracks: { title: string; description: string; examples: string[] }[];
  };

  const sections: string[] = [
    "# Examples",
    "",
    "Runnable Telo applications, grouped into tracks. Start with the first track and",
    "read on in order. To run an example, install [`@telorun/cli`](/learn/telo-cli),",
    "and run `telo <file-url>` to execute it. Most examples carry their own tests,",
    "listed beneath the example with the same one-line command.",
    "",
  ];

  for (const track of catalog.tracks) {
    sections.push(`## ${track.title}`, "", track.description, "");
    for (const name of track.examples) {
      const entry = readExample(build, name);
      if (entry) sections.push(renderEntry(build, entry));
    }
  }

  return sections.join("\n").replace(/\n+$/, "\n");
}
