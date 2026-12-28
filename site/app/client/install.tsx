import { createRoot } from "react-dom/client";

import { InstallTabs } from "../components/InstallTabs.tsx";

export function mount(element: HTMLElement): void {
  const choices = [...element.querySelectorAll<HTMLElement>("[data-choice]")].map((panel) => ({
    label: panel.dataset.choice!,
    html: panel.querySelector("[data-html]")!.innerHTML,
  }));
  createRoot(element).render(<InstallTabs choices={choices} />);
}
