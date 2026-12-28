// The docs home: the one page the site itself writes. Its Markdown form feeds the agent files.
export const HOME_TITLE = "Describe the application. Telo checks it and runs it.";
export const HOME_DESCRIPTION =
  "APIs, screens, scheduled work and long-running processes, declared in YAML and verified before they start.";

export const HOME_ACTIONS = [
  { label: "Quickstart", href: "/learn/getting-started", primary: true },
  { label: "Your first HTTP API", href: "/learn/first-http-api", primary: false },
];

export const HOME_MANIFEST = `kind: Telo.Application
metadata:
  name: HelloConsole
  version: 1.0.0
imports:
  Console: oci://ghcr.io/telorun/console@<version>
targets:
  - invoke: !ref Console.writeLine
    inputs:
      output: "Hello from Telo!"`;

export const HOME_TERMINAL = `$ telo ./hello.yaml
Hello from Telo!`;

export const HOME_STARTS = [
  {
    label: "From a prompt",
    lang: null,
    code: "Read https://docs.telo.run/llms.txt, install the Telo CLI,\nand build me an HTTP API that keeps a reading list in SQLite.\nRun telo check until it passes, then start it.",
  },
  { label: "macOS and Linux", lang: "sh", code: "curl -fsSL https://telo.sh/install.sh | sh" },
  { label: "Windows", lang: "powershell", code: "irm https://telo.sh/install.ps1 | iex" },
  { label: "npm", lang: "sh", code: "npm install -g @telorun/cli" },
];

export const HOME_BUILDS = [
  { title: "An API", text: "Validated requests, typed responses and an OpenAPI document", example: "url-shortener", href: "/learn/first-http-api" },
  { title: "An internal tool", text: "Tables, forms and create, edit and delete screens", example: "report-console", href: "/build/user-interfaces" },
  { title: "A workflow", text: "Steps that continue where they stopped after a crash", example: "approval-workflow", href: "/build/durable-execution" },
  { title: "A scheduled job", text: "Work that runs on a schedule, with a page to watch it", example: "nightly-report", href: "/examples/nightly-report" },
  { title: "An AI assistant", text: "A chat with tools, over any model provider", example: "chat", href: "/examples/chat" },
];

export const HOME_BEYOND = [
  { title: "Release", text: "One version and changelog flow for npm, Cargo, PyPI, Docker, Helm and Telo. Works in projects with no Telo in them.", link: "Release a repository", href: "/release" },
  { title: "Deploy", text: "Package an application, or host environments on your own machines or Kubernetes.", link: "Choose where to run", href: "/deploy" },
  { title: "Extend", text: "Write your own resource kinds in YAML, TypeScript or Rust.", link: "Author a module", href: "/extend/authoring-a-module" },
];

export const HOME_LINKS = [...HOME_ACTIONS, ...HOME_BUILDS, ...HOME_BEYOND].map((entry) => entry.href);

export function homeMarkdown(link: (address: string) => string, substitute: (text: string) => string): string {
  return substitute(
    [
      `# ${HOME_TITLE}`,
      HOME_DESCRIPTION,
      HOME_ACTIONS.map((a) => `[${a.label}](${link(a.href)})`).join(" · "),
      "```yaml\n" + HOME_MANIFEST + "\n```",
      "```console\n" + HOME_TERMINAL + "\n```",
      "## Get started",
      ...HOME_STARTS.map((s) => `### ${s.label}\n\n\`\`\`${s.lang ?? "text"}\n${s.code}\n\`\`\``),
      "## What do you want to build?",
      HOME_BUILDS.map((b) => `- [${b.title}](${link(b.href)}): ${b.text} (examples/${b.example})`).join("\n"),
      "## Beyond a single application",
      ...HOME_BEYOND.map((b) => `### ${b.title}\n\n${b.text}\n\n[${b.link}](${link(b.href)})`),
    ].join("\n\n") + "\n",
  );
}
