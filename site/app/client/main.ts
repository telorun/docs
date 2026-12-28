// Everything a page does with scripts. What needs React is loaded only when a page has it.
import { THEME_KEY } from "../theme.ts";

const root = document.documentElement;

function toggleTheme(): void {
  const dark = root.classList.toggle("dark");
  try {
    localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
  } catch (error) {
    console.warn("The theme choice cannot be stored in this browser.", error);
  }
}

function toggleMenu(button: HTMLElement): void {
  const sidebar = document.querySelector<HTMLElement>(".sidebar")!;
  const open = sidebar.dataset.state !== "open";
  sidebar.dataset.state = open ? "open" : "closed";
  button.setAttribute("aria-expanded", String(open));
}

const resets = new WeakMap<Element, number>();
function copy(button: Element): void {
  const scope = button.closest("[data-copy-scope]")!;
  const block = scope.querySelector('.start-panel[data-state="active"] pre') ?? scope.querySelector("pre")!;
  const say = (text: string) => {
    button.querySelector("span")!.textContent = text;
    clearTimeout(resets.get(button));
    resets.set(button, window.setTimeout(() => (button.querySelector("span")!.textContent = "Copy"), 1600));
  };
  navigator.clipboard.writeText(block.textContent ?? "").then(
    () => say("Copied"),
    (error) => {
      console.warn("Copying to the clipboard failed.", error);
      say("Select the text instead");
    },
  );
}

const reportFailure = (what: string) => (error: unknown) => console.error(`${what} could not start.`, error);

const askButton = document.querySelector<HTMLButtonElement>("[data-ask]");

/** What a manifest's button asks about: its name, and the address of the section holding it. */
async function aboutManifest(button: Element): Promise<{ name: string | undefined; page: string }> {
  const { manifestName } = await import("./ask-stream.ts");
  const block = button.closest("[data-copy-scope]")!;
  const heading = [...document.querySelectorAll("main :is(h2, h3, h4, h5, h6)[id]")]
    .filter((h) => h.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING)
    .at(-1);
  return {
    name: manifestName(block.querySelector("pre")!.textContent ?? ""),
    page: location.pathname + (heading ? `#${heading.id}` : ""),
  };
}

/** `opener` gets the focus back. */
function openAsk(opener: HTMLElement): void {
  if (!askButton) return;
  const { ask: url, telo, base } = askButton.dataset;
  const about = opener.hasAttribute("data-ask-about") ? aboutManifest(opener) : undefined;
  Promise.all([import("./ask.tsx"), about]).then(
    ([ask, manifest]) => ask.openAsk({ url: url!, telo: telo!, base: base!, about: manifest, opener }),
    reportFailure("Ask"),
  );
}

const searchButton = document.querySelector<HTMLButtonElement>("[data-search]");
function openSearch(): void {
  if (!searchButton) return;
  import("./search.tsx").then((search) => search.openSearch(searchButton.dataset.search!), reportFailure("Search"));
}

document.addEventListener("click", (event) => {
  const button = (event.target as Element).closest("button");
  if (!button) return;
  if (button.hasAttribute("data-theme-toggle")) toggleTheme();
  else if (button.hasAttribute("data-menu")) toggleMenu(button);
  else if (button.hasAttribute("data-search")) openSearch();
  else if (button.hasAttribute("data-ask") || button.hasAttribute("data-ask-about")) openAsk(button);
  else if (button.hasAttribute("data-copy")) copy(button);
});

document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k" || !searchButton) return;
  event.preventDefault();
  openSearch();
});

/** A heading that moved to another page: a server never sees it, so the page left behind sends on. */
function forward(): void {
  const map = document.querySelector<HTMLElement>("[data-forward]")?.dataset.forward;
  if (!map || !location.hash) return;
  const moved = JSON.parse(map) as Record<string, string>;
  const raw = location.hash.slice(1);
  let heading = raw;
  try {
    heading = decodeURIComponent(raw);
  } catch (error) {
    // A hash that is not valid percent-encoding names no heading; anything else is a real failure.
    if (!(error instanceof URIError)) throw error;
  }
  const target = moved[heading];
  if (target) location.replace(target);
}
forward();
addEventListener("hashchange", forward);

const islands: Record<string, () => Promise<{ mount(element: HTMLElement): Promise<void> | void }>> = {
  explorer: () => import("./explorer.tsx"),
  requests: () => import("./requests.tsx"),
  install: () => import("./install.tsx"),
  benchmarks: () => import("./benchmarks.tsx"),
};

// Each island starts as it comes near the screen, after the text is there to read.
const near = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      near.unobserve(entry.target);
      const element = entry.target as HTMLElement;
      const name = element.dataset.island!;
      islands[name]()
        .then((island) => island.mount(element))
        .catch(reportFailure(`The ${name} on this page`));
    }
  },
  { rootMargin: "400px" },
);
for (const element of document.querySelectorAll("[data-island]")) near.observe(element);
