import { Copy, MessageSquare } from "lucide-react";

import type { CodeBlockData } from "../page-model.ts";

/** Its click is handled once for the page (client/main.ts), which copies the block's `<pre>`. */
export function CopyButton() {
  return (
    <button type="button" className="copy needs-js" data-copy>
      <Copy className="size-3.5" aria-hidden />
      <span aria-live="polite">Copy</span>
    </button>
  );
}

/** On a manifest: opens the Ask panel about it. Shown only on a page whose header offers Ask. */
export function AskAboutButton() {
  return (
    <button type="button" className="copy ask-about needs-js" data-ask-about>
      <MessageSquare className="size-3.5" aria-hidden />
      <span>Ask</span>
    </button>
  );
}

const MANIFEST = /^\s*(#[^\n]*\n\s*)*kind:\s*Telo\.(Application|Library)\b/;

export function CodeBlock({ code }: { code: CodeBlockData }) {
  return (
    <div className="code-block" data-copy-scope>
      <div className="code-bar">
        <span className="code-name">{code.title ?? code.lang ?? ""}</span>
        {MANIFEST.test(code.source) && <AskAboutButton />}
        <CopyButton />
      </div>
      <div dangerouslySetInnerHTML={{ __html: code.html }} />
    </div>
  );
}
