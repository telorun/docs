import { Tabs } from "radix-ui";

import { CopyButton } from "./CodeBlock.tsx";

export interface InstallChoice {
  label: string;
  html: string;
}

export function InstallTabs({ choices }: { choices: InstallChoice[] }) {
  // A tab's value becomes part of an element id, so it is a position, never the label.
  return (
    <Tabs.Root defaultValue="0" className="code-block" data-copy-scope>
      <div className="code-bar flex-wrap">
        <Tabs.List className="needs-js flex flex-wrap gap-x-4" aria-label="How to install">
          {choices.map((choice, index) => (
            <Tabs.Trigger key={choice.label} value={String(index)} className="segment">
              {choice.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <CopyButton />
      </div>
      {choices.map((choice, index) => (
        // Every panel is in the page; the unselected ones are hidden only where tabs work.
        <Tabs.Content key={choice.label} value={String(index)} forceMount className="start-panel" data-choice={choice.label}>
          <p className="no-js-only px-4 pt-3 text-sm font-medium">{choice.label}</p>
          <div data-html dangerouslySetInnerHTML={{ __html: choice.html }} />
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
