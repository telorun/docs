import { createRoot } from "react-dom/client";

import { RequestPanel } from "../components/RequestPanel.tsx";

export function mount(element: HTMLElement): void {
  const pairs = [...element.querySelectorAll<HTMLElement>("[data-pair]")].map((pair) => ({
    label: pair.dataset.pair!,
    title: pair.querySelector("[data-title]")!.textContent!,
    requestHtml: pair.querySelector("[data-request]")!.innerHTML,
    responseHtml: pair.querySelector("[data-response]")!.innerHTML,
  }));
  createRoot(element).render(<RequestPanel pairs={pairs} />);
}
