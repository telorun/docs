// What the content build hands the React views. No runtime code: both sides import types only.
import type { BenchmarkHistory } from "./client/benchmark-data.ts";
import type { Exploration } from "./exploration.ts";

export interface CodeBlockData {
  lang: string | null;
  title: string | null;
  source: string;
  /** Highlighted `<pre>`. */
  html: string;
  /** On a complete manifest; `url` is where its island reads the same from. */
  explore?: Exploration & { url: string };
}

export interface RequestPair {
  label: string;
  request: CodeBlockData;
  response: CodeBlockData;
}

type Props = Record<string, string | number | boolean>;

/** A page body. Elements are expanded only down to code blocks; everything else stays HTML. */
export type ContentNode =
  | { type: "text"; value: string }
  | { type: "element"; tag: string; props: Props; html?: string; children?: ContentNode[] }
  | ({ type: "code" } & CodeBlockData)
  | { type: "requests"; pairs: RequestPair[] }
  /** Null while `dev` is still fetching them. */
  | { type: "benchmarks"; results: BenchmarkHistory | null };

export interface SidebarPage {
  label: string;
  href: string;
}

export interface SidebarGroup {
  label: string | null;
  collapsed: boolean;
  pages: SidebarPage[];
}

export interface Tab {
  label: string;
  href: string;
}

export interface Banner {
  tone: "info" | "problem";
  text: string;
  link?: { label: string; href: string };
}

export interface Chrome {
  /** `""`, or `/next` for the release candidate. */
  base: string;
  tabs: Tab[];
  activeTab: string | null;
  sidebar: SidebarGroup[];
  path: string;
  banners: Banner[];
  /** The Ask panel's server and the telo version of these pages; null where Ask is hidden. */
  assistant: { url: string; telo: string } | null;
}

export interface Head {
  title: string;
  ogTitle: string;
  description: string;
  canonical: string;
  ogType: "article" | "website";
  image: string;
  noindex: boolean;
  breadcrumbs: { name: string; url?: string }[] | null;
}

export interface Footer {
  license: { name: string; href: string };
}

export interface MarkdownPage {
  view: "page";
  head: Head;
  chrome: Chrome;
  footer: Footer;
  crumb: string | null;
  heading: string;
  lede: string | null;
  meta: string[];
  body: ContentNode[];
  /** Headings of this page that moved, by the fragment that named them. */
  forward?: Record<string, string>;
}

export interface HomePage {
  view: "home";
  head: Head;
  chrome: Chrome;
  footer: Footer;
  home: HomeContent;
}

export interface HomeContent {
  title: string;
  lede: string;
  actions: { label: string; href: string; primary: boolean }[];
  sample: { file: string; manifest: CodeBlockData; terminal: CodeBlockData };
  starts: { label: string; code: CodeBlockData }[];
  builds: { title: string; text: string; example: string; href: string }[];
  beyond: { title: string; text: string; link: string; href: string }[];
}

export interface NotFoundPage {
  view: "not-found";
  head: Head;
  chrome: Chrome;
  footer: Footer;
}

export type ViewData = MarkdownPage | HomePage | NotFoundPage;
