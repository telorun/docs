import { CornerDownRight } from "lucide-react";
import * as React from "react";

import type { StepGraph, StepRow } from "../exploration.ts";

export function StepGraphView(props: {
  graph: StepGraph;
  selected: string | null;
  onSelect?: (row: StepRow) => void;
}) {
  const { graph, selected, onSelect } = props;
  const prefix = React.useId();
  const open = (section: string) => {
    const target = document.getElementById(`${prefix}${section}`);
    target?.scrollIntoView({ block: "nearest" });
    target?.focus({ preventScroll: true });
  };
  return (
    <div className="step-graph" role="group" aria-label="Steps, in order">
      {graph.sections.map((section) => (
        <section key={section.id}>
          <p className="step-title" id={`${prefix}${section.id}`} tabIndex={-1}>
            <b>{section.title}</b> <span>{section.kind}</span>
          </p>
          <ol>
            {section.rows.map((row) => {
              const Body = onSelect ? "button" : "span";
              return (
                <li key={row.id} style={{ "--depth": row.depth } as React.CSSProperties}>
                  {row.branch && <p className="step-branch">{row.branch}</p>}
                  <Body
                    className={`step${selected === row.id ? " on" : ""}`}
                    {...(onSelect ? { type: "button" as const, onClick: () => onSelect(row), "aria-pressed": selected === row.id } : {})}
                  >
                    <b>{row.name}</b>
                    <span>{row.detail}</span>
                  </Body>
                  {row.section && onSelect && (
                    <button type="button" className="step-link" onClick={() => open(row.section!)}>
                      <CornerDownRight className="size-3.5" aria-hidden />
                      steps of {row.target}
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
