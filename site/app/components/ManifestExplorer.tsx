import { Tabs } from "radix-ui";
import * as React from "react";

import type { Exploration, StepRow } from "../exploration.ts";
import { holderOfLine } from "../selection.ts";
import { AskAboutButton, CopyButton } from "./CodeBlock.tsx";
import { ResourceGraphView } from "./ResourceGraphView.tsx";
import { StepGraphView } from "./StepGraphView.tsx";

const HINT = "Select anything underlined, or a node in the graph, to see what it is.";

/**
 * A complete manifest beside its graph. The same component renders the static page and, with
 * `interactive`, takes it over in the browser.
 */
export function ManifestExplorer(props: {
  title: string;
  codeHtml: string;
  exploration: Exploration;
  interactive?: boolean;
}) {
  const { exploration, interactive } = props;
  const { infos, items, nodeInfo, resources, steps } = exploration;
  const [view, setView] = React.useState<string>(exploration.open);
  const [info, setInfo] = React.useState<string | null>(null);
  const [item, setItem] = React.useState<number | null>(null);
  const [node, setNode] = React.useState<string | null>(null);
  const [step, setStep] = React.useState<string | null>(null);
  const [lines, setLines] = React.useState<[number, number] | null>(null);
  const code = React.useRef<HTMLDivElement>(null);
  // Kept across renders, so React leaves the marked lines and names alone.
  const [markup] = React.useState(() => ({ __html: props.codeHtml }));

  const spans = () => [...code.current!.querySelectorAll<HTMLElement>(".x")];
  const lineOf = (element: Element) => Number(element.closest("[data-line]")?.getAttribute("data-line"));

  React.useEffect(() => {
    code.current?.querySelector("pre")?.setAttribute("aria-label", "Manifest. The arrow keys select a name and show what it is.");
  }, []);
  React.useEffect(() => {
    for (const span of spans()) span.classList.toggle("sel", Number(span.dataset.x) === item);
    for (const line of code.current!.querySelectorAll<HTMLElement>("[data-line]")) {
      const at = Number(line.dataset.line);
      line.classList.toggle("on", lines !== null && at >= lines[0] && at <= lines[1]);
    }
  });

  /** Scrolls the code pane only, never the page. */
  const reveal = (element: Element) => {
    const pane = element.closest("pre")!;
    const top = element.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    if (top < 0 || top > pane.clientHeight - 24) pane.scrollTop += top - 40;
  };

  const selectName = (span: HTMLElement) => {
    const index = Number(span.dataset.x);
    const line = lineOf(span);
    setItem(index);
    setInfo(infos[items[index]]);
    setLines(null);
    setNode(holderOfLine(resources.nodes, line));
    setStep(holderOfLine(steps?.sections.flatMap((s) => s.rows) ?? [], line));
  };

  const showPart = (range: [number, number] | null) => {
    setItem(null);
    setLines(range);
    const first = range && code.current!.querySelector(`[data-line="${range[0]}"]`);
    if (first) reveal(first);
  };
  const selectNode = (id: string) => {
    setNode(id);
    setStep(null);
    showPart(resources.nodes.find((n) => n.id === id)!.lines);
    setInfo(infos[nodeInfo[id]] ?? null);
  };
  const selectStep = (row: StepRow) => {
    setStep(row.id);
    const target = resources.nodes.find((n) => n.name === row.target);
    setNode(target?.id ?? null);
    showPart(row.lines);
    const about = target ? (infos[nodeInfo[target.id]] ?? "") : "";
    setInfo(`<h3>${escape(row.name)}</h3><p>${escape(row.detail)}</p>${about}`);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const all = spans();
    const at = all.findIndex((span) => Number(span.dataset.x) === item);
    let next: HTMLElement | undefined;
    if (event.key === "ArrowRight") next = all[at + 1];
    else if (event.key === "ArrowLeft") next = all[Math.max(0, at - 1)];
    else if (event.key === "ArrowDown") next = at < 0 ? all[0] : all.find((s) => lineOf(s) > lineOf(all[at]));
    else if (event.key === "ArrowUp" && at >= 0) {
      const above = all.filter((s) => lineOf(s) < lineOf(all[at])).at(-1);
      next = above && all.find((s) => lineOf(s) === lineOf(above));
    } else if (event.key === "Escape") {
      setItem(null);
      setInfo(null);
      return;
    } else return;
    event.preventDefault();
    if (!next) return;
    selectName(next);
    reveal(next);
    next.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const nameAt = (target: EventTarget) => (target as Element).closest<HTMLElement>(".x");
  const graphs = (
    <>
      <Tabs.Content value="resources" className="explorer-graph" tabIndex={-1}>
        <ResourceGraphView graph={resources} selected={node} onSelect={interactive ? selectNode : undefined} />
      </Tabs.Content>
      {steps && (
        <Tabs.Content value="steps" className="explorer-graph" tabIndex={-1}>
          <StepGraphView graph={steps} selected={step} onSelect={interactive ? selectStep : undefined} />
        </Tabs.Content>
      )}
    </>
  );

  return (
    <Tabs.Root value={view} onValueChange={setView} className="code-block explorer" data-copy-scope>
      <div className="code-bar">
        <span className="code-name">{props.title}</span>
        <span className="flex items-center gap-x-4">
          {steps && (
            <Tabs.List className="needs-js flex gap-x-3" aria-label="Graph">
              <Tabs.Trigger value="resources" className="segment">
                Resources
              </Tabs.Trigger>
              <Tabs.Trigger value="steps" className="segment">
                Steps
              </Tabs.Trigger>
            </Tabs.List>
          )}
          <AskAboutButton />
          <CopyButton />
        </span>
      </div>
      <div className="explorer-body">
        <div
          ref={code}
          className="explorer-code"
          data-code
          dangerouslySetInnerHTML={markup}
          onKeyDown={interactive ? onKeyDown : undefined}
          onClick={interactive ? (event) => { const span = nameAt(event.target); if (span) selectName(span); } : undefined}
          onPointerOver={
            interactive
              ? (event) => {
                  const span = event.pointerType === "mouse" ? nameAt(event.target) : null;
                  if (span) selectName(span);
                }
              : undefined
          }
        />
        <div className="explorer-info needs-js" aria-live="polite">
          {info ? <div dangerouslySetInnerHTML={{ __html: info }} /> : <p className="hint">{HINT}</p>}
        </div>
        <div className="explorer-side">{graphs}</div>
      </div>
    </Tabs.Root>
  );
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
