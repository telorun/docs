import type { Config } from "@react-router/dev/config";

import { readPrerenderPaths } from "./app/site-data.server.ts";

// `dev` renders each request from the data the dev script keeps fresh; a build renders every
// address to a file. `ssr` stays on: without it the router insists on hydrating, and nothing here
// does. The server bundle it leaves in `build/server` is never deployed.
const dev = process.env.DOCS_DEV === "1";

export default {
  future: {
    v8_middleware: true,
    v8_splitRouteModules: true,
    v8_viteEnvironmentApi: true,
    v8_passThroughRequests: true,
    v8_trailingSlashAwareDataRequests: true,
  },
  ssr: true,
  prerender: dev ? undefined : () => readPrerenderPaths(),
} satisfies Config;
