import { createRoot } from "react-dom/client";

import { ManifestExplorer } from "../components/ManifestExplorer.tsx";
import type { Exploration } from "../exploration.ts";

export async function mount(element: HTMLElement): Promise<void> {
  const response = await fetch(element.dataset.url!);
  if (!response.ok) throw new Error(`${element.dataset.url}: ${response.status}`);
  const exploration = (await response.json()) as Exploration;
  createRoot(element).render(
    <ManifestExplorer
      title={element.dataset.title!}
      codeHtml={element.querySelector("[data-code]")!.innerHTML}
      exploration={exploration}
      interactive
    />,
  );
}
