// Hover and description Markdown as HTML. Raw HTML in it is dropped, never passed through.
import { toHtml } from "hast-util-to-html";
import type { Root } from "hast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

const processor = unified().use(remarkParse).use(remarkGfm).use(remarkRehype);

export function markdownHtml(markdown: string): string {
  return toHtml(processor.runSync(processor.parse(markdown)) as Root);
}
