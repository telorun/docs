// The rendered client directory as static hosting serves it: `<address>.html`, the static files
// beside the pages, `404.html` for everything else.
import { cpSync, existsSync, readdirSync, renameSync, rmSync, rmdirSync } from "node:fs";
import path from "node:path";

function flattenPages(root: string, directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "assets" && entry.name !== "_assets") flattenPages(root, file);
      if (existsSync(file) && readdirSync(file).length === 0) rmdirSync(file);
    } else if (entry.name.endsWith(".data") || entry.name === "__spa-fallback.html") {
      // Navigation is ordinary links, so no page asks for its data.
      rmSync(file);
    } else if (entry.name === "index.html" && directory !== root) {
      renameSync(file, `${directory}.html`);
    }
  }
}

export function writeStaticOutput(clientDirectory: string, staticDirectory: string): void {
  flattenPages(clientDirectory, clientDirectory);
  // The pages load none of the router's scripts: only its styles and fonts are used.
  const assets = path.join(clientDirectory, "assets");
  for (const file of readdirSync(assets)) if (file.endsWith(".js")) rmSync(path.join(assets, file));
  cpSync(staticDirectory, clientDirectory, { recursive: true });
}
