import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";

import type * as React from "react";
import { isRouteErrorResponse, Links, Meta, Outlet } from "react-router";

import type { Route } from "./+types/root";
import { ANALYTICS_SCRIPT, ANALYTICS_SRC } from "./analytics.ts";
import stylesheet from "./styles.css?url";
import { THEME_SCRIPT } from "./theme.ts";

export const links: Route.LinksFunction = () => [
  { rel: "icon", type: "image/svg+xml", href: "/telo.svg" },
  { rel: "stylesheet", href: stylesheet },
  // Written by the content build, beside the pages.
  { rel: "stylesheet", href: "/code-colors.css" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    // The theme script sets classes before hydration.
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <Meta />
        <Links />
        {/* Privacy-friendly analytics by Plausible; the preview is not counted. */}
        {import.meta.env.PROD && (
          <>
            <script async src={ANALYTICS_SRC} />
            <script dangerouslySetInnerHTML={{ __html: ANALYTICS_SCRIPT }} />
          </>
        )}
      </head>
      <body className="min-h-dvh antialiased">
        {children}
        {/* No hydration: the page is complete as written, and this adds behaviour to it. */}
        {/* The preview reloads an open page after a rebuild. */}
        {import.meta.env.DEV && <script type="module" src="/@vite/client" />}
        <script type="module" src="/client/main.js" />
      </body>
    </html>
  );
}

export default function Root() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const message = isRouteErrorResponse(error) ? String(error.data) : (error as Error).message;
  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-semibold">This page could not be shown</h1>
      <pre className="mt-4 whitespace-pre-wrap">{message}</pre>
    </main>
  );
}
