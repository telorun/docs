import { data } from "react-router";

import type { Route } from "./+types/document";
import { DocumentView } from "../components/DocumentView.tsx";
import { headTags } from "../head-tags.ts";
import type { ViewData } from "../page-model.ts";
import { readBuildFailure, readView } from "../site-data.server.ts";

export function loader({ url }: Route.LoaderArgs) {
  const pathname = decodeURIComponent(url.pathname);
  const address = pathname.length > 1 ? pathname.replace(/\/$/, "") : pathname;
  const found = readView(address);
  const view = found ?? readView("/404");
  const failure = readBuildFailure();
  if (!view) throw new Response(failure ?? `Nothing was built for ${address}`, { status: 500 });
  if (failure) view.chrome.banners.push({ tone: "problem", text: failure });
  return data<ViewData>(view, { status: found ? 200 : 404 });
}

export const meta: Route.MetaFunction = ({ data: view }) => (view ? headTags(view.head) : []);

export default function Document({ loaderData }: Route.ComponentProps) {
  return <DocumentView view={loaderData} />;
}
