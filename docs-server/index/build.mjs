// Builds the data docs-server answers from, at image build time: one SQLite index from the site
// build's records, and per telo version that release's CLI with the standard library warmed into its
// cache. Nothing of it is fetched when the server runs.
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseArgs, promisify } from "node:util";
import { parse as parseYaml } from "yaml";

import { sectionParts } from "./section-parts.mjs";

const run = promisify(execFile);
const PARALLEL = 8;

const { values } = parseArgs({
  options: {
    records: { type: "string" },
    redirects: { type: "string" },
    out: { type: "string" },
    /** `<version>=<directory>` of an installed `@telorun/cli`, instead of installing it. */
    cli: { type: "string", multiple: true, default: [] },
  },
});
for (const name of ["records", "redirects", "out"]) {
  if (!values[name]) {
    console.error("usage: build.mjs --records <dir> --redirects <redirects.yaml> --out <dir> [--cli <version>=<dir>]");
    process.exit(2);
  }
}
const out = path.resolve(values.out);
const installed = new Map(values.cli.map((entry) => entry.split("=")));

const editions = ["current", "next"].flatMap((name) => {
  const file = path.join(values.records, `${name}.json`);
  if (name === "next" && !existsSync(file)) return [];
  return [{ ...JSON.parse(readFileSync(file, "utf8")), prefix: name === "current" ? "" : "/next" }];
});

/** A record's address without the edition's prefix. */
function bare(url, prefix) {
  const rest = url.slice(prefix.length);
  return rest === "" || rest.startsWith("#") ? `/${rest}` : rest;
}

async function inParallel(items, work) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) await work(item);
    }),
  );
}

function installCli(version, directory) {
  const local = installed.get(version);
  if (local) return path.join(path.resolve(local), "node_modules/@telorun/cli/bin/telo.mjs");
  const target = path.join(directory, "cli");
  console.log(`installing @telorun/cli@${version}`);
  execFileSync("npm", ["install", "--prefix", target, "--omit=dev", "--no-audit", "--no-fund", `@telorun/cli@${version}`], {
    stdio: ["ignore", "inherit", "inherit"],
  });
  return path.join(target, "node_modules/@telorun/cli/bin/telo.mjs");
}

/** `telo check` exits non-zero on findings, so its report is read whatever it exits with. */
async function check(cli, file) {
  let stdout;
  try {
    ({ stdout } = await run(process.execPath, [cli, "check", file, "-o", "json"], { maxBuffer: 64 * 1024 * 1024 }));
  } catch (error) {
    if (!error.stdout) throw error;
    stdout = error.stdout;
  }
  return JSON.parse(stdout);
}

/** Every standard library module of an edition, pinned, and its manifest in the edition's cache. */
async function warmStandardLibrary(edition, cli, directory) {
  const modules = new Map();
  for (const { kind } of edition.records.filter((record) => record.type === "kind")) {
    modules.set(kind.module, `${kind.ref}@${kind.version}`);
  }
  const imports = new Map();
  await inParallel(modules, async ([name, ref]) => {
    const { stdout } = await run(process.execPath, [cli, "module", "manifest", ref, "--json"], {
      maxBuffer: 64 * 1024 * 1024,
    });
    imports.set(name, `${ref}#${JSON.parse(stdout).integrity}`);
  });
  await inParallel(imports, async ([name, source]) => {
    const file = path.join(directory, "warm", name, "telo.yaml");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      `kind: Telo.Application\nmetadata: { name: Warm, version: 1.0.0 }\nimports: { Module: ${source} }\n`,
    );
    const report = await check(cli, file);
    const unread = report.diagnostics.find((d) => d.code === "IMPORT_UNRESOLVED");
    if (unread) throw new Error(`${source} could not be read: ${unread.message}`);
  });
  rmSync(path.join(directory, "warm"), { recursive: true, force: true });
  return imports;
}

function kindMarkdown(record, source) {
  const { kind } = record;
  const alias = kind.id.split(".")[0];
  const fields = kind.fields.map(
    (field) =>
      `- \`${field.name}\`${field.type ? ` (${field.type}${field.required ? ", required" : ""})` : field.required ? " (required)" : ""}` +
      (field.description ? `: ${field.description}` : ""),
  );
  return [
    `# ${kind.id}`,
    `A standard library kind of the module \`${kind.module}\` ${kind.version}.`,
    record.description,
    "## Import",
    `The alias before the colon is yours to choose; a kind is written \`<alias>.${kind.id.split(".")[1]}\`.`,
    `\`\`\`yaml\nimports: { ${alias}: ${source} }\n\`\`\``,
    "## Fields",
    fields.length > 0 ? fields.join("\n") : "It takes no fields.",
  ].join("\n\n");
}

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

mkdirSync(out, { recursive: true });
const database = path.join(out, "index.sqlite");
const partial = `${database}.partial`;
rmSync(partial, { force: true });
const db = new DatabaseSync(partial);
db.exec(`
  CREATE TABLE editions (telo TEXT PRIMARY KEY, prefix TEXT NOT NULL, current INTEGER NOT NULL, origin TEXT NOT NULL);
  CREATE TABLE records (id INTEGER PRIMARY KEY, telo TEXT NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL,
    page TEXT NOT NULL, page_url TEXT NOT NULL, url TEXT NOT NULL, description TEXT NOT NULL,
    import TEXT, module TEXT, part INTEGER NOT NULL);
  CREATE VIRTUAL TABLE records_fts USING fts5(title, page, text, tokenize = "porter unicode61 tokenchars '_'");
  CREATE TABLE names (telo TEXT NOT NULL, name TEXT NOT NULL, record_id INTEGER NOT NULL);
  CREATE INDEX names_by_name ON names (telo, name);
  -- One row per part; a section that fits one answer has one. \`address\` and \`list_part\` are how a
  -- part is asked for: its own heading, or the section's address and its number.
  CREATE TABLE sections (telo TEXT NOT NULL, url TEXT NOT NULL, ord INTEGER NOT NULL, part INTEGER NOT NULL,
    parts INTEGER NOT NULL, level INTEGER NOT NULL, title TEXT, address TEXT NOT NULL, list_part INTEGER NOT NULL,
    page TEXT NOT NULL, markdown TEXT NOT NULL, PRIMARY KEY (telo, url, ord, part));
  CREATE TABLE anchors (telo TEXT NOT NULL, url TEXT NOT NULL, anchor TEXT NOT NULL, ord INTEGER NOT NULL,
    part INTEGER NOT NULL, PRIMARY KEY (telo, url, anchor));
  CREATE TABLE kinds (telo TEXT NOT NULL, url TEXT NOT NULL, anchor TEXT NOT NULL, title TEXT NOT NULL,
    markdown TEXT NOT NULL, PRIMARY KEY (telo, url, anchor));
  CREATE TABLE redirects (telo TEXT NOT NULL, source TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY (telo, source));
`);

const insert = {
  edition: db.prepare("INSERT INTO editions VALUES (?, ?, ?, ?)"),
  record: db.prepare("INSERT INTO records VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"),
  text: db.prepare("INSERT INTO records_fts (rowid, title, page, text) VALUES (?, ?, ?, ?)"),
  name: db.prepare("INSERT INTO names VALUES (?, ?, ?)"),
  section: db.prepare("INSERT INTO sections VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"),
  anchor: db.prepare("INSERT OR IGNORE INTO anchors VALUES (?, ?, ?, ?, ?)"),
  kind: db.prepare("INSERT INTO kinds VALUES (?, ?, ?, ?, ?)"),
  redirect: db.prepare("INSERT INTO redirects VALUES (?, ?, ?)"),
};

const redirects = Object.entries(parseYaml(readFileSync(values.redirects, "utf8")) ?? {});

for (const edition of editions) {
  const { telo, prefix } = edition;
  const directory = path.join(out, "telo", telo);
  mkdirSync(directory, { recursive: true });
  // The marker anchors one cache here for every module warmed beneath this directory.
  writeFileSync(path.join(directory, "telo-workspace.yaml"), "{}\n");
  const cli = installCli(telo, directory);
  const imports = await warmStandardLibrary(edition, cli, directory);
  writeFileSync(path.join(directory, "check.json"), JSON.stringify({ cli, imports: [...imports.values()] }));

  db.exec("BEGIN");
  insert.edition.run(telo, prefix, prefix === "" ? 1 : 0, edition.origin);

  // Sections first: a search record of an oversized section becomes one per part.
  const documents = new Map();
  const split = new Map();
  for (const document of edition.documents) {
    const url = bare(document.url, prefix);
    const sections = document.sections.map((section, ord) => {
      const address = section.id === null ? url : `${url}#${section.id}`;
      const parts = sectionParts(section.markdown, section.anchors).map((part, index) => {
        const own = index > 0 && part.heading !== null;
        return {
          ...part,
          title: own ? part.heading.title : section.title,
          address: own ? `${url}#${part.heading.anchor}` : address,
          listPart: own ? 1 : index + 1,
        };
      });
      parts.forEach((part, index) => {
        insert.section.run(
          telo, url, ord, index + 1, parts.length, section.level, part.title, part.address, part.listPart,
          document.title, part.markdown,
        );
        for (const anchor of part.anchors) insert.anchor.run(telo, url, anchor, ord, index + 1);
      });
      if (section.id !== null) insert.anchor.run(telo, url, section.id, ord, 1);
      if (parts.length > 1) split.set(address, parts);
      return { ...section, address, parts };
    });
    if (sections.length > 0) insert.anchor.run(telo, url, "", 0, 1);
    documents.set(url, sections);
  }

  /** What a heading holding no text of its own says: the first of its subsections. */
  function textBelow(address) {
    const sections = documents.get(address.split("#")[0]) ?? [];
    const at = sections.findIndex((section) => section.address === address);
    for (let next = at + 1; at >= 0 && sections[next]?.level > sections[at].level; next++) {
      const text = sections[next].markdown.replace(/^#+ .*$/gm, "").trim();
      if (text) return text;
    }
    return "";
  }

  const ids = new Map();
  const named = new Set(edition.names.map(({ type, url, title }) => `${type}\0${url}\0${title}`));
  for (const record of edition.records) {
    const url = bare(record.url, prefix);
    const key = `${record.type}\0${record.url}\0${record.title}`;
    const source = record.kind ? imports.get(record.kind.module) : null;
    const text = record.text.trim() || record.description.trim() || textBelow(url);
    // Nothing to show of it, and nothing leads to it.
    if (!text && !named.has(key)) continue;
    const parts = (record.type === "page" || record.type === "section") && split.get(url);
    const rows = parts
      ? parts.map((part) => ({ url: part.address, part: part.listPart, text: part.markdown }))
      : [{ url, part: 1, text }];
    for (const row of rows) {
      const { lastInsertRowid } = insert.record.run(
        telo, record.type, record.title, record.page, url.split("#")[0], row.url, record.description,
        source, record.kind?.module ?? null, row.part,
      );
      insert.text.run(lastInsertRowid, record.title, record.page, row.text);
      if (!ids.has(key)) ids.set(key, lastInsertRowid);
    }
    if (record.kind) {
      const [page, anchor] = url.split("#");
      insert.kind.run(telo, page, anchor, record.title, kindMarkdown(record, source));
    }
  }
  for (const { name, type, url, title } of edition.names) {
    const id = ids.get(`${type}\0${url}\0${title}`);
    if (id === undefined) throw new Error(`the name "${name}" leads to no record (${type} ${url})`);
    insert.name.run(telo, name, id);
  }
  // A table row has an address of its own on the page: a diagnostic code's, and a module's
  // (`module-<name>`, the id the site gives the row). One row may name several codes.
  const rows = [
    ...edition.records.filter((r) => r.type === "code").map((r) => ({ url: r.url, cell: `[^|]*\`${escaped(r.title)}\`[^|]*` })),
    // The whole cell is the module's name, bare or linked: `api-key` is not `api-key-sql`.
    ...edition.records.filter((r) => r.kind).map((r) => ({
      url: `${r.url.split("#")[0]}#module-${r.kind.module}`,
      cell: `\\[?\`?${escaped(r.kind.module)}\`?(?:\\]\\([^)]*\\))?`,
    })),
  ];
  for (const { url, cell } of rows) {
    const [page, anchor] = bare(url, prefix).split("#");
    const row = new RegExp(`^\\|\\s*${cell}\\s*\\|`, "m");
    const found = (documents.get(page) ?? [])
      .flatMap((section, ord) => section.parts.map((part, index) => ({ ord, part: index + 1, markdown: part.markdown })))
      .find((part) => row.test(part.markdown));
    if (found) insert.anchor.run(telo, page, anchor, found.ord, found.part);
    else throw new Error(`no table row of ${page} holds ${anchor}`);
  }
  const lines = new Map(redirects);
  /** Whether following the lines from `target` ends at a page this version has, or on another site. */
  const reaches = (target) => {
    const seen = new Set();
    for (let at = target; at !== undefined && !seen.has(at); ) {
      const [page, anchor] = at.split("#");
      if (/^https?:/.test(at) || documents.has(page)) return true;
      seen.add(at);
      const plain = lines.get(page);
      at = (anchor && lines.get(at)) ?? (anchor && plain && !plain.includes("#") ? `${plain}#${anchor}` : plain);
    }
    return false;
  };
  // As on the site: a line on a page's address applies only where the version lacks the page, and a
  // line naming a heading only where the page lacks the heading and following the lines from its target ends at a page the version has.
  for (const [source, target] of redirects) {
    const [page, anchor] = source.split("#");
    const sections = documents.get(page);
    const held =
      sections !== undefined &&
      (anchor === undefined ||
        sections.some((section) => section.id === anchor || section.parts.some((part) => part.anchors.includes(anchor))));
    const unreachable = anchor !== undefined && sections !== undefined && !reaches(target);
    if (!held && !unreachable) insert.redirect.run(telo, source, target);
  }
  db.exec("COMMIT");
  console.log(`indexed telo ${telo}: ${edition.records.length} records, ${edition.documents.length} pages, ${imports.size} modules`);
}

db.close();
renameSync(partial, database);
