// One page's Markdown into what the site shows of it: title, description, body and companion.
import GithubSlugger from "github-slugger";
import type { Element, ElementContent, Root, RootContent, Text } from "hast";
import { toHtml } from "hast-util-to-html";
import { toString } from "hast-util-to-string";
import type { Root as MarkdownRoot, RootContent as MarkdownContent } from "mdast";
import rehypeRaw from "rehype-raw";
import remarkFrontmatter from "remark-frontmatter";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { parse as parseYaml } from "yaml";

import type { ContentNode } from "../app/page-model.ts";
import type { CodeHighlighter } from "./highlight.ts";
import { substituteVersions } from "./module-versions.ts";
import { pairRequests } from "./request-pairs.ts";
import { drawTermLists } from "./term-lists.ts";

export interface LinkRewrite {
  /** What the page links to; undefined keeps the link as written. */
  href?: string;
  /** What the Markdown companion links to. */
  companionHref?: string;
  size?: { width: number; height: number } | null;
  problem?: string;
  /** A heading of a page of this site, checked once every page is rendered. */
  anchor?: { address: string; id: string };
}

export interface RenderOptions {
  markdown: string;
  fallbackTitle: string;
  versions: Map<string, string>;
  highlight: CodeHighlighter;
  rewrite(href: string, image: boolean): LinkRewrite;
  /** Sees every element before its id is read, and may give it one. */
  decorate?(element: Element): void;
}

/** The text under one heading; the part before the first has neither id nor title. */
export interface PageSection {
  id: string | null;
  title: string | null;
  description: string;
  text: string;
}

export interface PageProblem {
  line: number;
  message: string;
  severity: "error" | "warning";
}

export interface RenderedPage {
  title: string;
  description: string;
  /** The page's own `description:`, shown under its title. */
  summary: string | null;
  body: ContentNode[];
  ids: Set<string>;
  anchors: { address: string; id: string; line: number }[];
  problems: PageProblem[];
  companion: string;
  sections: PageSection[];
}

const HEADING = /^h[1-6]$/;
const DESCRIPTION_LENGTH = 200;

function firstParagraph(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= DESCRIPTION_LENGTH) return flat;
  const head = flat.slice(0, DESCRIPTION_LENGTH);
  const stop = head.lastIndexOf(". ");
  return stop > 60 ? head.slice(0, stop + 1) : `${head.slice(0, head.lastIndexOf(" "))}…`;
}

function visitMarkdown(node: MarkdownRoot | MarkdownContent, visit: (node: MarkdownContent) => void): void {
  if (node.type !== "root") visit(node);
  if ("children" in node) for (const child of node.children) visitMarkdown(child, visit);
}

export function renderMarkdown(options: RenderOptions): RenderedPage {
  const { markdown, versions, highlight } = options;
  const problems: PageProblem[] = [];
  const anchors: RenderedPage["anchors"] = [];
  const rewrites = new Map<string, LinkRewrite>();
  const rewrite = (href: string, image: boolean, line: number): LinkRewrite => {
    const key = `${image}\0${href}`;
    let result = rewrites.get(key);
    if (!result) rewrites.set(key, (result = options.rewrite(href, image)));
    if (result.problem && !problems.some((p) => p.line === line && p.message === result.problem)) {
      problems.push({ line, message: result.problem, severity: "error" });
    }
    const { anchor } = result;
    // A link is read once from the Markdown and once from the HTML.
    if (anchor && !anchors.some((a) => a.line === line && a.address === anchor.address && a.id === anchor.id)) {
      anchors.push({ ...anchor, line });
    }
    return result;
  };

  const parser = unified().use(remarkParse).use(remarkFrontmatter).use(remarkGfm);
  const tree = parser.parse(markdown) as MarkdownRoot;

  let summary: string | null = null;
  let bodyStart = 0;
  const first = tree.children[0];
  if (first?.type === "yaml") {
    bodyStart = first.position!.end.offset!;
    try {
      const frontmatter = parseYaml(first.value) as { description?: unknown } | null;
      if (typeof frontmatter?.description === "string") summary = frontmatter.description.replace(/\s+/g, " ").trim();
    } catch (error) {
      problems.push({ line: 1, message: `frontmatter: ${(error as Error).message}`, severity: "warning" });
    }
  }

  const unresolved = (line: number) => (ref: string) =>
    problems.push({ line, message: `${ref}@<version> names no package of this release`, severity: "warning" });
  const edits: { start: number; end: number; text: string }[] = [];
  visitMarkdown(tree, (node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    const line = node.position?.start.line ?? 1;
    if (node.type === "link" || node.type === "image" || node.type === "definition") {
      const next = rewrite(node.url, node.type === "image", line).companionHref;
      if (next !== undefined && start !== undefined && end !== undefined) {
        const at = markdown.slice(start, end).lastIndexOf(node.url);
        if (at >= 0) edits.push({ start: start + at, end: start + at + node.url.length, text: next });
      }
    } else if (node.type === "html" && start !== undefined && end !== undefined) {
      for (const match of markdown.slice(start, end).matchAll(/\b(href|src)=(["'])([^"']*)\2/g)) {
        const next = rewrite(match[3], match[1] === "src", line).companionHref;
        const at = start + match.index + match[1].length + 2;
        if (next !== undefined) edits.push({ start: at, end: at + match[3].length, text: next });
      }
    }
    if (node.type === "text" || node.type === "inlineCode" || node.type === "code" || node.type === "html") {
      node.value = substituteVersions(node.value, versions, unresolved(line));
    }
  });

  let companion = markdown;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    companion = companion.slice(0, edit.start) + edit.text + companion.slice(edit.end);
  }
  companion = `${substituteVersions(companion.slice(bodyStart), versions).trim()}\n`;

  const processor = unified()
    .use(remarkRehype, {
      allowDangerousHtml: true,
      handlers: {
        // A custom element carries the fence through the HTML pass untouched.
        code: (_state: unknown, node: { lang?: string | null; meta?: string | null; value: string }) => ({
          type: "element" as const,
          tagName: "fenced-code",
          properties: {
            dataLang: node.lang ?? "",
            dataTitle: /title="([^"]*)"/.exec(node.meta ?? "")?.[1] ?? "",
          },
          children: [{ type: "text" as const, value: node.value }],
        }),
      },
    })
    .use(rehypeRaw, { passThrough: [] });
  const hast = processor.runSync(tree) as Root;

  const slugger = new GithubSlugger();
  const ids = new Set<string>();
  let title: string | null = null;
  let description: string | null = null;

  const transform = (nodes: (RootContent | ElementContent)[]): ElementContent[] => {
    const out: ElementContent[] = [];
    for (const node of nodes) {
      if (node.type === "comment" || node.type === "doctype") continue;
      if (node.type !== "element") {
        out.push(node as Text);
        continue;
      }
      const line = node.position?.start.line ?? 1;
      const properties = node.properties;
      options.decorate?.(node);
      if (typeof properties.id === "string") ids.add(properties.id);
      if (node.tagName === "a" && typeof properties.href === "string") {
        const { href } = rewrite(properties.href, false, line);
        if (href !== undefined) properties.href = href;
      }
      if (node.tagName === "img" && typeof properties.src === "string") {
        const { href, size } = rewrite(properties.src, true, line);
        if (href !== undefined) properties.src = href;
        if (size && properties.width === undefined) Object.assign(properties, size);
        properties.loading = "lazy";
      }
      if (HEADING.test(node.tagName)) {
        const text = toString(node).trim();
        if (node.tagName === "h1") {
          if (title === null) {
            title = text;
            ids.add(slugger.slug(text));
            continue;
          }
          node.tagName = "h2";
        }
        const id = typeof properties.id === "string" ? properties.id : slugger.slug(text);
        properties.id = id;
        ids.add(id);
        node.children = transform(node.children);
        node.children.push({
          type: "element",
          tagName: "a",
          properties: { href: `#${id}`, className: ["anchor"], ariaLabel: `Link to ${text}` },
          children: [{ type: "text", value: "#" }],
        });
        out.push(node);
        continue;
      }
      if (node.tagName !== "fenced-code") node.children = transform(node.children);
      if (node.tagName === "p" && description === null) {
        const text = toString(node).trim();
        if (text) description = firstParagraph(text);
      }
      if (node.tagName === "table") {
        out.push({ type: "element", tagName: "div", properties: { className: ["table-scroll"], tabIndex: 0 }, children: [node] });
        continue;
      }
      out.push(node);
    }
    return out;
  };

  const elements = transform(hast.children);
  const holdsCode = (node: ElementContent): boolean =>
    node.type === "element" && (node.tagName === "fenced-code" || node.children.some(holdsCode));

  const content = (nodes: ElementContent[]): ContentNode[] => {
    const out: ContentNode[] = [];
    for (const node of nodes) {
      if (node.type === "text") {
        out.push({ type: "text", value: node.value });
      } else if (node.type === "element" && node.tagName === "fenced-code") {
        const source = toString(node);
        const lang = String(node.properties.dataLang || "") || null;
        if (lang === "benchmark-results") {
          // The build fills the results in.
          out.push({ type: "benchmarks", results: null });
          continue;
        }
        out.push({
          type: "code",
          lang,
          title: String(node.properties.dataTitle || "") || null,
          source,
          html: highlight(source, lang),
        });
      } else if (node.type === "element") {
        const props = reactProps(node);
        if (holdsCode(node)) out.push({ type: "element", tag: node.tagName, props, children: content(node.children) });
        else if (node.children.length === 0) out.push({ type: "element", tag: node.tagName, props });
        else out.push({ type: "element", tag: node.tagName, props, html: toHtml(node.children) });
      }
    }
    return pairRequests(out);
  };

  const sections: PageSection[] = [];
  let section: PageSection = { id: null, title: null, description: "", text: "" };
  const close = () => {
    section.text = section.text.replace(/\s+/g, " ").trim();
    if (section.text || section.title) sections.push(section);
  };
  for (const node of elements) {
    if (node.type === "element" && (node.tagName === "h2" || node.tagName === "h3")) {
      close();
      const heading = toString({ ...node, children: node.children.slice(0, -1) }).trim();
      section = { id: String(node.properties.id), title: heading, description: "", text: "" };
      continue;
    }
    if (node.type === "comment") continue;
    const text = toString(node).trim();
    if (!section.description && node.type === "element" && node.tagName === "p" && text) {
      section.description = firstParagraph(text);
    }
    section.text += ` ${text}`;
  }
  close();

  return {
    title: title ?? options.fallbackTitle,
    description: summary ?? description ?? title ?? options.fallbackTitle,
    summary,
    // After the sections: search reads the tables as written.
    body: content(drawTermLists(elements)),
    ids,
    anchors,
    problems,
    companion,
    sections,
  };
}

const REACT_NAMES: Record<string, string> = {
  class: "className", for: "htmlFor", tabindex: "tabIndex", colspan: "colSpan", rowspan: "rowSpan",
};

/** An element's own attributes as React props, read from its serialized start tag. */
function reactProps(node: Element): Record<string, string | number | boolean> {
  const tag = toHtml({ ...node, children: [] });
  const open = tag.slice(node.tagName.length + 1, tag.indexOf(">"));
  const props: Record<string, string | number | boolean> = {};
  for (const [, name, , value] of open.matchAll(/([^\s=/]+)(="([^"]*)")?/g)) {
    // A style string is no React prop; page bodies do not use one outside code.
    if (name === "style") continue;
    props[REACT_NAMES[name] ?? name] =
      value === undefined ? true : value.replace(/&#x22;/g, '"').replace(/&#x26;/g, "&");
  }
  return props;
}
