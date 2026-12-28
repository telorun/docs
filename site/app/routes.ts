import { index, route, type RouteConfig } from "@react-router/dev/routes";

// One module answers every address: the content build decides what each one is.
export default [
  index("routes/document.tsx", { id: "home" }),
  route("*", "routes/document.tsx", { id: "page" }),
] satisfies RouteConfig;
