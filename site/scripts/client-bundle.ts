// The scripts the pages load, built apart from the pages themselves: the pages are not hydrated.
import path from "node:path";
import { build, type InlineConfig } from "vite";

import { siteDirectory } from "./cli-options.ts";

export function clientBuild(outDir: string, watch: boolean): Promise<unknown> {
  const config: InlineConfig = {
    configFile: false,
    root: siteDirectory,
    base: "/client/",
    publicDir: false,
    logLevel: "warn",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      outDir,
      emptyOutDir: true,
      modulePreload: false,
      watch: watch ? {} : null,
      rollupOptions: {
        // Radix marks its modules "use client", which means nothing to a browser bundle.
        onwarn(warning, warn) {
          if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
        },
        input: path.join(siteDirectory, "app", "client", "main.ts"),
        output: { entryFileNames: "main.js", chunkFileNames: "[name]-[hash].js" },
      },
    },
  };
  return build(config);
}

// Run by `dev` as a process of its own: a build sets NODE_ENV for the whole process, which the dev
// server beside it cannot take.
if (import.meta.main) await clientBuild(process.argv[2], true);
