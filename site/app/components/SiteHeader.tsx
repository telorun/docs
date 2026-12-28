import { Menu, MessageSquare, Search } from "lucide-react";

import type { Chrome } from "../page-model.ts";
import { ThemeToggle } from "./ThemeToggle.tsx";

export function SiteHeader({ chrome }: { chrome: Chrome }) {
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background">
      <div className="gutter flex items-center gap-3 py-3">
        <a className="flex items-center gap-2.5 text-[17px] font-semibold" href={chrome.base || "/"}>
          <img src="/telo.svg" alt="" width={28} height={28} />
          Telo <span className="font-normal text-muted-foreground max-[520px]:hidden">docs</span>
        </a>
        {/* The header's tools: search, and beside it whatever else asks about the documentation. */}
        <div className="header-tools">
          <button
            type="button"
            className="search-button needs-js"
            data-search={chrome.base}
            aria-keyshortcuts="Control+K Meta+K"
          >
            <Search className="size-4 flex-none" aria-hidden />
            <span className="truncate">Search</span>
            <kbd>Ctrl K</kbd>
          </button>
          {chrome.assistant && (
            <button
              type="button"
              className="ask-button needs-js"
              data-ask={chrome.assistant.url}
              data-telo={chrome.assistant.telo}
              data-base={chrome.base}
            >
              <MessageSquare className="size-4 flex-none" aria-hidden />
              <span className="max-[520px]:sr-only">Ask</span>
            </button>
          )}
        </div>
        <ThemeToggle />
        <button type="button" className="icon-button needs-js wide:hidden" data-menu aria-label="Menu" aria-expanded="false">
          <Menu className="size-[19px]" aria-hidden />
        </button>
      </div>
      <nav className="gutter tabs" aria-label="Sections">
        {chrome.tabs.map((tab) => (
          <a key={tab.label} href={tab.href} aria-current={tab.label === chrome.activeTab ? "true" : undefined}>
            {tab.label}
          </a>
        ))}
      </nav>
    </header>
  );
}
