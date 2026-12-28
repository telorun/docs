// Each page's Markdown companion, cut at its second and third level headings, with the ids the
// rendered page gives them. What a reader of the records serves as a page or one section of it.
import GithubSlugger from "github-slugger";
import type { Nodes } from "mdast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

export interface DocumentSection {
  /** Null for what precedes the first heading. */
  id: string | null;
  title: string | null;
  level: number;
  /** Ids of the deeper headings inside it. */
  anchors: string[];
  markdown: string;
}

export interface SearchDocument {
  url: string;
  title: string;
  sections: DocumentSection[];
}

const textOf = (node: Nodes): string =>
  "value" in node ? node.value : "children" in node ? node.children.map(textOf).join("") : "";

export function documentSections(markdown: string): DocumentSection[] {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(markdown);
  const headings: { depth: number; offset: number; title: string }[] = [];
  const visit = (node: Nodes) => {
    if (node.type === "heading") {
      headings.push({ depth: node.depth, offset: node.position!.start.offset!, title: textOf(node).trim() });
    } else if ("children" in node) node.children.forEach(visit);
  };
  visit(tree);

  const slugger = new GithubSlugger();
  const sections: DocumentSection[] = [{ id: null, title: null, level: 1, anchors: [], markdown: "" }];
  const starts = [0];
  for (const heading of headings) {
    const id = slugger.slug(heading.title);
    const current = sections[sections.length - 1];
    if (heading.depth === 2 || heading.depth === 3) {
      sections.push({ id, title: heading.title, level: heading.depth, anchors: [], markdown: "" });
      starts.push(heading.offset);
    } else if (heading.depth > 3) current.anchors.push(id);
  }
  sections.forEach((section, index) => {
    section.markdown = markdown.slice(starts[index], starts[index + 1]).trim();
  });
  return sections.filter((section) => section.markdown !== "");
}
