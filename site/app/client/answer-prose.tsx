// The model's prose as React elements. It is never trusted with markup: no HTML, no link of its own
// (the links of an answer are its sources), and no code but `bash`, `console` and `json` blocks, since
// a manifest reaches a reader only as a checked one. What the parser takes for markup, such as the
// `<path>` of `telo run <path>`, is shown as the text it is.
import type { Nodes } from "mdast";
import * as React from "react";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

import { CopyButton } from "../components/CodeBlock.tsx";
import { isUncheckedManifest } from "./answer-prose-text.ts";

const SHOWN = new Set(["bash", "console", "json"]);
const parser = unified().use(remarkParse).use(remarkGfm);

export function LeftOut() {
  return <p className="ask-note">An unchecked example was left out here.</p>;
}

export function Code({ title, html, source }: { title: string; html?: string; source: string }) {
  return (
    <div className="code-block" data-copy-scope>
      <div className="code-bar">
        <span className="code-name">{title}</span>
        <CopyButton />
      </div>
      {html === undefined ? (
        <pre className="shiki" tabIndex={0}>
          <code>{source}</code>
        </pre>
      ) : (
        <div dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </div>
  );
}

function render(node: Nodes, key: number): React.ReactNode {
  const children = () => ("children" in node ? node.children.map(render) : null);
  if (isUncheckedManifest(node)) return <LeftOut key={key} />;
  switch (node.type) {
    case "text":
      return node.value;
    case "paragraph":
      return <p key={key}>{children()}</p>;
    case "inlineCode":
      return <code key={key}>{node.value}</code>;
    case "strong":
      return <strong key={key}>{children()}</strong>;
    case "emphasis":
      return <em key={key}>{children()}</em>;
    case "heading":
      return <h4 key={key}>{children()}</h4>;
    case "list":
      return node.ordered ? <ol key={key}>{children()}</ol> : <ul key={key}>{children()}</ul>;
    case "listItem":
      return <li key={key}>{children()}</li>;
    case "code":
      // Empty while its fence is still being written.
      if (node.value === "") return null;
      return SHOWN.has(node.lang ?? "") ? <Code key={key} title={node.lang!} source={node.value} /> : <LeftOut key={key} />;
    case "html":
      return node.value;
    case "table": {
      const [head, ...rows] = node.children;
      const row = (cells: typeof head, Cell: "th" | "td", index: number) => (
        <tr key={index} className="border-b border-current/20">
          {cells.children.map((cell, at) => (
            <Cell key={at} className="px-2 py-1 align-top">
              {render(cell, at)}
            </Cell>
          ))}
        </tr>
      );
      return (
        <div key={key} className="my-2 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm [&_code]:whitespace-nowrap">
            <thead>{row(head, "th", 0)}</thead>
            <tbody>{rows.map((cells, index) => row(cells, "td", index))}</tbody>
          </table>
        </div>
      );
    }
    default:
      return "children" in node ? <React.Fragment key={key}>{children()}</React.Fragment> : null;
  }
}

export function Prose({ text }: { text: string }) {
  const tree = React.useMemo(() => parser.parse(text), [text]);
  // A block the parser takes for markup is a paragraph to the reader.
  return (
    <>
      {tree.children.map((node, key) => (node.type === "html" ? <p key={key}>{render(node, key)}</p> : render(node, key)))}
    </>
  );
}
