// A small records file in the shape the site build writes, so the tests' index holds addresses they
// can name and builds without a site build. `documentSections` is the site's own, so the two agree.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { documentSections } from "../../../site/content/search/documents.ts";

// Two editions: the current one, and a release candidate under /next/ with a page and a kind the
// current one does not have.
const [out, telo, next] = process.argv.slice(2);
const origin = "https://docs.telo.run";

const long = (heading: string) => `## ${heading}\n\n${`A long line about ${heading.toLowerCase()}. `.repeat(500)}\n`;

const paragraphs = (word: string, count: number) => `A long line about ${word}. `.repeat(100).concat("\n\n").repeat(count);
const lines = (word: string, count: number) => `${word}: a line of a listing that goes on and on and on\n`.repeat(count);

// One section of about 120 KB: two deeper headings, the second over one part's size on its own, then
// a block with no blank line that is over it too, and a word found nowhere else at the very end.
const huge = [
  "# Huge page\n\nOne section of it is far over the limit.\n\n## Everything\n\nIt begins here.\n\n",
  `#### First deep heading\n\n${paragraphs("first", 8)}`,
  `#### Second deep heading\n\n${paragraphs("second", 14)}`,
  `\`\`\`text\n${lines("listing", 900)}\`\`\`\n\nThe zanzibar marker ends the section.\n`,
].join("");

const pages: { url: string; title: string; markdown: string }[] = [
  {
    url: "/learn/getting-started",
    title: "Getting Started",
    markdown:
      "# Getting Started\n\nInstall the telo command.\n\n## Your first manifest\n\nPrint a line with the console module.\n\n### Run it\n\nRun `telo ./hello.yaml` to print a line.\n\n## Next steps\n\nRead about lines of code.\n",
  },
  { url: "/build/logging", title: "Logging", markdown: "# Logging\n\n## Print a line\n\nA line can be a log record.\n" },
  { url: "/build/testing", title: "Testing", markdown: "# Testing\n\n## Assert a line\n\nAssert what a manifest prints, line by line.\n" },
  { url: "/build/studio", title: "Studio", markdown: "# Studio\n\n## Print preview\n\nA line of the editor.\n" },
  { url: "/deploy", title: "Deploy", markdown: "# Deploy\n\n## Package\n\nPackage an application into one file.\n" },
  { url: "/reference/huge", title: "Huge page", markdown: huge },
  { url: "/build/headings", title: "Headings", markdown: "# Headings\n\n## Hollow\n\n### Under it\n\nThe text below a hollow heading.\n" },
  { url: "/reference/cli", title: "CLI", markdown: "# CLI\n\n## telo run <path>\n\nRuns a manifest.\n" },
  {
    url: "/reference/diagnostics",
    title: "Diagnostics",
    markdown:
      "# Diagnostics\n\n## CEL\n\n| Code | Meaning |\n| --- | --- |\n| `CEL_UNKNOWN_FIELD` | A property does not exist on the value's schema at that path. |\n| `CEL_SYNTAX_ERROR` | The expression does not parse. |\n| `CEL_FIRST_OF_TWO`, `CEL_SECOND_OF_TWO` | Two codes of one row. |\n\n## Notes\n\nSee CEL_UNKNOWN_FIELD above; unknown field, unknown field, unknown field.\n",
  },
  {
    url: "/reference/large",
    title: "Large page",
    markdown: `# Large page\n\nIt is over the limit.\n\n${long("Alpha")}\n${long("Beta")}\n${long("Gamma")}`,
  },
];

const kind = (module: string, version: string, id: string, description: string) => ({
  type: "kind",
  title: id,
  page: "Standard library",
  url: `/reference/standard-library#${id}`,
  description,
  text: `${id}\n${description}`,
  kind: {
    id,
    module,
    ref: `oci://ghcr.io/telorun/${module}`,
    version,
    import: `oci://ghcr.io/telorun/${module}@${version}`,
    fields: [{ name: "encoding", type: "string", required: false, description: "How text is written." }],
  },
});

type Page = (typeof pages)[number];

function edition(prefix: "" | "/next", version: string, extra: Page[], kinds: ReturnType<typeof kind>[]) {
  const documents = [
    ...[...pages, ...extra].map((page) => ({ url: page.url, title: page.title, sections: documentSections(page.markdown) })),
    {
      url: "/reference/standard-library",
      title: "Standard library",
      sections: documentSections("# Standard library\n\n## Related\n\n| Module | Kinds |\n| --- | --- |\n| [`console-extra`](https://hub.telo.run) | `Other` |\n\n## Modules\n\n| Module | Kinds |\n| --- | --- |\n| console | `WriteLine` |\n"),
    },
  ].map((document) => ({ ...document, url: prefix + document.url }));

  const codes = ["CEL_UNKNOWN_FIELD", "CEL_SYNTAX_ERROR", "CEL_FIRST_OF_TWO", "CEL_SECOND_OF_TWO"];
  const records = [
    ...documents.flatMap((document) =>
      document.sections.map((section) => {
        const hollow = section.title === "Hollow";
        return {
          type: section.id === null ? "page" : "section",
          title: section.title ?? document.title,
          page: document.title,
          url: section.id === null ? document.url : `${document.url}#${section.id}`,
          description: hollow ? "" : (section.title ?? document.title),
          text: hollow ? "" : section.markdown,
        };
      }),
    ),
    ...kinds.map((record) => ({ ...record, url: prefix + record.url })),
    ...codes.map((code) => ({
      type: "code",
      title: code,
      page: "Diagnostics",
      url: `${prefix}/reference/diagnostics#${code}`,
      description: `${code} in the CEL section.`,
      text: code === "CEL_UNKNOWN_FIELD" ? "A property does not exist." : "The expression does not parse.",
    })),
    // A command's record shares its address with the section that documents it.
    {
      type: "command",
      title: "telo run",
      page: "CLI",
      url: `${prefix}/reference/cli#telo-run-path`,
      description: "Runs a manifest.",
      text: "telo run",
    },
  ];
  const names = records
    .filter((record) => record.type === "kind" || record.type === "code" || record.type === "command")
    .map(({ type, title, url, description }) => ({ name: title.toLowerCase(), type, title, url, description }));
  return { telo: version, origin, records, names, documents };
}

const writeLine = kind("console", "0.21.0", "Console.WriteLine", "Writes a line of text to standard output.");
const candidate = {
  url: "/build/candidate",
  title: "Candidate",
  markdown: "# Candidate\n\n## Only in the candidate\n\nA page the release candidate adds.\n",
};

mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "current.json"), JSON.stringify(edition("", telo, [], [writeLine])));
writeFileSync(
  path.join(out, "next.json"),
  JSON.stringify(
    edition("/next", next, [candidate], [writeLine, kind("console", "0.21.0", "Console.Beep", "Sounds the terminal bell.")]),
  ),
);
