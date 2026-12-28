// Code blocks, highlighted with the grammar the VS Code extension ships.
import { createHash } from "node:crypto";
import { createHighlighter, type Highlighter, type LanguageRegistration } from "shiki";

const LANGUAGES: Record<string, string> = {
  yaml: "telo", yml: "telo", telo: "telo",
  sh: "bash", bash: "bash", shell: "bash", zsh: "bash",
  console: "shellsession", powershell: "powershell",
  ts: "ts", typescript: "ts", js: "js", javascript: "js", jsx: "jsx", tsx: "tsx",
  json: "json", toml: "toml", diff: "diff", html: "html", css: "css",
  dockerfile: "dockerfile", sql: "sql", rust: "rust", ini: "ini", nginx: "nginx",
};

/** A selectable name in a manifest, by offsets into the code. */
export interface CodeMark {
  start: number;
  end: number;
  item: number;
}

/** With `marks`, each is wrapped in `<span data-x>` and every line carries its number. */
export type CodeHighlighter = (code: string, lang: string | null, marks?: CodeMark[]) => string;

const highlighted = new Map<string, string>();
/** Each distinct token style, once: a class is far shorter than a style on every token. */
const tokenClasses = new Map<string, string>();

function tokenClass(style: string): string {
  let name = tokenClasses.get(style);
  if (!name) tokenClasses.set(style, (name = `k${tokenClasses.size}`));
  return name;
}

/** The stylesheet for every class handed out so far. */
export function codeColorStyles(): string {
  const rules = [...tokenClasses].map(([style, name]) => `.${name}{${style}}`);
  return `${rules.join("\n")}\n.shiki span{color:var(--shiki-light)}\n.dark .shiki span{color:var(--shiki-dark)}\n@media (prefers-color-scheme:dark){html:not(.js) .shiki span{color:var(--shiki-dark)}}\n`;
}
const highlighters = new Map<string, Promise<Highlighter>>();

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function loadHighlighter(grammar: string): Promise<CodeHighlighter> {
  const version = createHash("sha256").update(grammar).digest("hex");
  let loading = highlighters.get(version);
  if (!loading) {
    const telo = { ...(JSON.parse(grammar) as LanguageRegistration), name: "telo" };
    loading = createHighlighter({
      themes: ["light-plus", "dark-plus"],
      langs: [...new Set(Object.values(LANGUAGES).filter((lang) => lang !== "telo")), "yaml", telo],
    });
    highlighters.set(version, loading);
  }
  const shiki = await loading;
  return (code, lang, marks) => {
    const language = lang ? LANGUAGES[lang] : undefined;
    if (!language) return `<pre class="shiki" tabindex="0"><code>${escapeHtml(code)}</code></pre>`;
    const key = `${version}\0${language}\0${code}\0${marks ? JSON.stringify(marks) : ""}`;
    let html = highlighted.get(key);
    if (html === undefined) {
      html = shiki.codeToHtml(code, {
        lang: language,
        themes: { light: "light-plus", dark: "dark-plus" },
        defaultColor: false,
        ...(marks
          ? {
              decorations: marks.map((mark) => ({
                start: mark.start,
                end: mark.end,
                properties: { class: "x", "data-x": String(mark.item) },
              })),
            }
          : {}),
        transformers: [
          {
            pre(node) {
              delete node.properties.style;
            },
            line(node, line) {
              if (marks) node.properties["data-line"] = line;
            },
            span(node) {
              const style = node.properties.style;
              if (typeof style !== "string") return;
              delete node.properties.style;
              this.addClassToHast(node, tokenClass(style));
            },
          },
        ],
      });
      highlighted.set(key, html);
    }
    return html;
  };
}
