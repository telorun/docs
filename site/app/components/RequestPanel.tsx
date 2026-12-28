import { Tabs } from "radix-ui";

import { CopyButton } from "./CodeBlock.tsx";

export interface PanelPair {
  label: string;
  title: string;
  requestHtml: string;
  responseHtml: string;
}

function Exchange({ pair }: { pair: PanelPair }) {
  return (
    <>
      <div data-copy-scope>
        <div className="code-bar">
          <span className="code-name" data-title>
            {pair.title}
          </span>
          <CopyButton />
        </div>
        <div data-request dangerouslySetInnerHTML={{ __html: pair.requestHtml }} />
      </div>
      <div className="answer" data-copy-scope>
        <div className="code-bar">
          <span className="code-name">Answer</span>
          <CopyButton />
        </div>
        <div data-response dangerouslySetInnerHTML={{ __html: pair.responseHtml }} />
      </div>
    </>
  );
}

/** Requests with their answers: without scripts each is there in order. */
export function RequestPanel({ pairs }: { pairs: PanelPair[] }) {
  if (pairs.length === 1) {
    return (
      <div className="code-block">
        <Exchange pair={pairs[0]} />
      </div>
    );
  }
  return (
    <Tabs.Root defaultValue="0" className="code-block">
      <Tabs.List className="code-bar needs-js request-choices" aria-label="Request">
        {pairs.map((pair, index) => (
          <Tabs.Trigger key={index} value={String(index)} className="segment">
            {pair.label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {pairs.map((pair, index) => (
        <Tabs.Content key={index} value={String(index)} forceMount className="start-panel" data-pair={pair.label}>
          <Exchange pair={pair} />
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
