import { ChevronRight } from "lucide-react";

import type { SidebarGroup, SidebarPage } from "../page-model.ts";

function PageLinks({ pages, path }: { pages: SidebarPage[]; path: string }) {
  return (
    <ul>
      {pages.map((page) => (
        <li key={page.href}>
          <a href={page.href} aria-current={page.href === path ? "page" : undefined}>
            {page.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Sidebar({ groups, path }: { groups: SidebarGroup[]; path: string }) {
  return (
    <>
      {groups.map((group, index) =>
        group.label === null ? (
          <PageLinks key={index} pages={group.pages} path={path} />
        ) : group.collapsed ? (
          // A native disclosure: it opens without scripts, and its links are in the page.
          <details key={group.label} open={group.pages.some((page) => page.href === path)}>
            <summary>
              {group.label}
              <ChevronRight className="size-3.5" aria-hidden />
            </summary>
            <PageLinks pages={group.pages} path={path} />
          </details>
        ) : (
          <section key={group.label}>
            <p className="group-label">{group.label}</p>
            <PageLinks pages={group.pages} path={path} />
          </section>
        ),
      )}
    </>
  );
}
