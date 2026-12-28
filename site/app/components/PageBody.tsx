import * as React from "react";

import type { CodeBlockData, ContentNode, RequestPair } from "../page-model.ts";
import { BenchmarkResults } from "./BenchmarkResults.tsx";
import { CodeBlock } from "./CodeBlock.tsx";
import { ManifestExplorer } from "./ManifestExplorer.tsx";
import { RequestPanel } from "./RequestPanel.tsx";

const RENAMED: Record<string, string> = { checked: "defaultChecked", value: "defaultValue" };

function Manifest({ code }: { code: CodeBlockData }) {
  const { url, ...exploration } = code.explore!;
  const title = code.title ?? "manifest";
  return (
    <div data-island="explorer" data-url={url} data-title={title}>
      <ManifestExplorer title={title} codeHtml={code.html} exploration={exploration} />
    </div>
  );
}

function Requests({ pairs }: { pairs: RequestPair[] }) {
  const panel = (
    <RequestPanel
      pairs={pairs.map((pair) => ({
        label: pair.label,
        title: pair.request.title ?? "Request",
        requestHtml: pair.request.html,
        responseHtml: pair.response.html,
      }))}
    />
  );
  return pairs.length > 1 ? <div data-island="requests">{panel}</div> : panel;
}

function render(node: ContentNode, key: number): React.ReactNode {
  if (node.type === "text") return node.value;
  if (node.type === "code") {
    return node.explore ? <Manifest key={key} code={node} /> : <CodeBlock key={key} code={node} />;
  }
  if (node.type === "requests") return <Requests key={key} pairs={node.pairs} />;
  if (node.type === "benchmarks") {
    return (
      <div key={key} data-island="benchmarks" className="benchmarks">
        <BenchmarkResults history={node.results} />
      </div>
    );
  }
  const props = Object.fromEntries(Object.entries(node.props).map(([name, value]) => [RENAMED[name] ?? name, value]));
  if (node.html !== undefined) {
    return React.createElement(node.tag, { ...props, key, dangerouslySetInnerHTML: { __html: node.html } });
  }
  return React.createElement(node.tag, { ...props, key }, node.children?.map(render));
}

export function PageBody({ body }: { body: ContentNode[] }) {
  return <div className="prose">{body.map(render)}</div>;
}
