// Turns the sources and the navigation into the data directory the site is rendered from: one view
// per address, the static files beside them, and every problem a reader would hit.
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { BenchmarkHistory } from "../app/client/benchmark-data.ts";
import type { Banner, Chrome, CodeBlockData, ContentNode, Footer, Head, SidebarGroup, ViewData } from "../app/page-model.ts";
import { viewFileName } from "../app/view-file.ts";
import { assistantAddress } from "./assistant-address.ts";
import { llmsFull, llmsIndex, type AgentPage } from "./agent-files.ts";
import { changedPages } from "./changed-pages.ts";
import { fillBenchmarks } from "./benchmark-history.ts";
import { withDerivedPages } from "./derived-pages/derived-pages.ts";
import { loadTemplating } from "./engine.ts";
import { readKindCatalog, type KindCatalog } from "./explore/kind-catalog.ts";
import { codeColorStyles, loadHighlighter, type CodeHighlighter } from "./highlight.ts";
import * as home from "./home.ts";
import { headerRules, redirectRules, type EditionRedirects } from "./hosting/rules.ts";
import { drawCards, indexMarkdown } from "./tab-index.ts";
import { imageSize } from "./image-size.ts";
import { addressWithBase, decodeLinkPart, invalidLink, resolveLink, type LinkContext } from "./link-resolution.ts";
import { renderMarkdown, type LinkRewrite, type RenderedPage } from "./markdown.ts";
import { readModuleVersions, substituteVersions } from "./module-versions.ts";
import { pageKey, parseNavigation, resolveNavigation } from "./navigation.ts";
import { PLATFORM_LEDGER, platformPrograms } from "./platform-programs.ts";
import { previewRelease } from "./next-release.ts";
import { createExplorer, type Explorer } from "./page-enrichment.ts";
import { headingForwards, parseRedirects, redirectProblems, redirectsFor } from "./redirects.ts";
import { codeAnchors, libraryAnchors, type TableAnchors } from "./search/anchors.ts";
import {
  codeRecord,
  commandRecords,
  exactNames,
  kindRecords,
  pageRecords,
  usualAliases,
  type ExactName,
  type SearchRecord,
} from "./search/records.ts";
import { documentSections, type SearchDocument } from "./search/documents.ts";
import { ORIGIN, ROBOTS, sitemap } from "./sitemap.ts";
import { fetchPinnedSource } from "./source-fetch.ts";
import { atTeloRelease, git, isCheckout, openSourceTree, type SourceTree } from "./source-tree.ts";
import {
  pinnedVersion,
  readPins,
  SOURCE_NAMES,
  SOURCE_REPOSITORIES,
  type SourceChoice,
  type SourceName,
} from "./sources.ts";

export interface Problem {
  severity: "error" | "warning";
  /** `<file>:<line>` in this repository or `<source>:<path>:<line>`. */
  where: string;
  message: string;
  /** The page it is shown on. */
  address?: string;
}

export interface SiteBuild {
  problems: Problem[];
  /** Every address with a view, `/404` included. */
  addresses: string[];
  /** Pages read from the sources. */
  pageCount: number;
  /** New or changed pages the navigation does not list. */
  unlisted: { file: string; source: SourceName; address: string }[];
  /** Files and directories whose change calls for another build. */
  watched: string[];
  /** The search records of each edition, `""` and `/next`. */
  search: { base: string; records: SearchRecord[] }[];
}

interface LoadedSource {
  tree: SourceTree;
  version: string;
  tag: string;
  /** What a link to one of its files on GitHub names: the release tag, or `main` for a directory. */
  ref: string;
}

interface Edition {
  base: "" | "/next";
  sources: Record<SourceName, LoadedSource>;
  versions: Map<string, string>;
  highlight: CodeHighlighter;
  catalog: KindCatalog;
  checkout: boolean;
}

/** The pages whose tables and headings have addresses of their own. */
const DIAGNOSTICS = "telo:docs/reference/diagnostics.md";
const LIBRARY = "telo:docs/reference/standard-library.md";
const CLI = "telo:cli/README.md";

const GRAMMAR = "ide/vscode/syntaxes/telo.tmLanguage.json";
const AGENT_FILES = ["/llms.txt", "/llms-full.txt"];

function directoryVersion(tree: SourceTree, file: string): string {
  return (JSON.parse(tree.read(file)) as { version: string }).version;
}

export async function buildSite(options: {
  repositoryRoot: string;
  choices: Record<SourceName, SourceChoice>;
  dataDirectory: string;
  /** `dev` also renders unlisted changed pages and shows problems on their pages. */
  mode: "dev" | "build";
  /** Asked once the pages are read; null while `dev` is still fetching it. */
  benchmarks: () => BenchmarkHistory | null;
}): Promise<SiteBuild> {
  const { repositoryRoot, choices, mode } = options;
  const cacheDirectory = path.join(repositoryRoot, ".cache");
  const pins = readPins(repositoryRoot);
  const assistant = assistantAddress(process.env.ASK_URL, mode);
  const problems: Problem[] = [];
  const warn = (message: string) => problems.push({ severity: "warning", where: "sources", message });

  async function loadEdition(base: "" | "/next", sourceChoices: Record<SourceName, SourceChoice>): Promise<Edition> {
    const load = async (name: SourceName): Promise<LoadedSource> => {
      const choice = sourceChoices[name];
      const directory =
        choice.kind === "directory" ? choice.directory : fetchPinnedSource(name, choice.version, cacheDirectory);
      let tree = openSourceTree(directory);
      if (sourceChoices.telo.kind === "pin") tree = atTeloRelease(tree, sourceChoices.telo.version);
      const pinned = choice.kind === "pin" ? choice.version : pinnedVersion(pins, name);
      const tag = SOURCE_REPOSITORIES[name].tag(pinned);
      let version = pinned;
      if (name === "telo") {
        if (choice.kind === "directory") version = directoryVersion(tree, "kernel/nodejs/package.json");
        tree = await withDerivedPages(tree, {
          warn,
          templating: () =>
            loadTemplating({
              checkout: choice.kind === "directory" ? directory : null,
              version: pinned,
              cacheDirectory,
            }),
        });
      }
      return { tree, version, tag, ref: choice.kind === "pin" ? tag : "main" };
    };
    const sources = { telo: await load("telo"), platform: await load("platform") };
    return {
      base,
      sources,
      versions: readModuleVersions(sources.telo.tree),
      highlight: await loadHighlighter(sources.telo.tree.read(GRAMMAR)),
      catalog: readKindCatalog(sources.telo.tree, warn),
      checkout: sourceChoices.telo.kind === "directory",
    };
  }

  const editions = [await loadEdition("", choices)];
  const preview = previewRelease(pins.telo.current, pins.telo.next);
  if (preview) {
    editions.push(await loadEdition("/next", { ...choices, telo: { kind: "pin", version: pins.telo.next! } }));
  }

  const navigationText = readFileSync(path.join(repositoryRoot, "navigation.yaml"), "utf8");
  const redirects = parseRedirects(readFileSync(path.join(repositoryRoot, "redirects.yaml"), "utf8"));
  const releases = `no release this site is built from (telo ${editions.map((e) => e.sources.telo.version).join(", ")}; platform studio-server ${editions[0].sources.platform.version})`;
  const navigation = resolveNavigation(
    parseNavigation(navigationText),
    editions.map((edition) => (source, file) => edition.sources[source].tree.files.has(file)),
    releases,
    new Set(redirects.keys()),
  );
  for (const problem of navigation.problems) {
    problems.push({
      severity: problem.warning ? "warning" : "error",
      where: `navigation.yaml:${problem.line}`,
      message: problem.message,
      address: problem.address,
    });
  }

  const staging = `${options.dataDirectory}.partial`;
  rmSync(staging, { recursive: true, force: true });
  const writeStatic = (address: string, content: string) => {
    const file = path.join(staging, "static", address);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  };
  const addresses: string[] = [];
  const writeView = (address: string, view: ViewData) => {
    addresses.push(address);
    mkdirSync(path.join(staging, "views"), { recursive: true });
    writeFileSync(path.join(staging, "views", viewFileName(address)), JSON.stringify(view));
  };

  const sitemapEntries: { url: string; lastmod: string }[] = [];
  const answered: Set<string>[] = [];
  const applications: EditionRedirects[] = [];
  const unlisted: SiteBuild["unlisted"] = [];
  const search: SiteBuild["search"] = [];
  const documents: { names: ExactName[]; documents: SearchDocument[] }[] = [];
  const watched = new Set<string>();
  let pageCount = 0;

  for (const [index, edition] of editions.entries()) {
    const nav = navigation.editions[index];
    const { base } = edition;
    const url = (address: string) => `${ORIGIN}${addressWithBase(base, address)}`;
    const companionUrl = (address: string) => (address === "/" ? `${ORIGIN}${base}/index.md` : `${url(address)}.md`);
    const indexed = nav.tabs.flatMap((tab) => (tab.index ? [{ tab, index: tab.index }] : []));
    const pageAddresses = ["/", ...nav.byAddress.keys(), ...indexed.map(({ index }) => index.address)];
    const siteAddresses = new Set([...pageAddresses, ...AGENT_FILES]);
    for (const address of pageAddresses) siteAddresses.add(address === "/" ? "/index.md" : `${address}.md`);
    answered.push(siteAddresses);
    const applied = redirectsFor(redirects, siteAddresses);
    applications.push({ base, redirects: applied, answered: siteAddresses });
    // Pages `dev` opens without their being listed: new or changed ones of a checkout.
    const previews =
      mode === "dev" && !base
        ? SOURCE_NAMES.filter((name) => choices[name].kind === "directory").flatMap((name) =>
            changedPages(edition.sources[name].tree)
              .filter((file) => !nav.byPage.has(pageKey(name, file)))
              .map((file) => ({ source: name, file, address: `/preview/${name}/${file.slice(0, -3)}` })),
          )
        : [];
    const context: LinkContext = {
      sources: Object.fromEntries(
        Object.entries(edition.sources).map(([name, source]) => [
          name,
          { files: source.tree.files, directories: source.tree.directories, tag: source.ref, version: source.version },
        ]),
      ) as LinkContext["sources"],
      byPage: new Map([...nav.byPage, ...previews.map((p) => [pageKey(p.source, p.file), p.address] as const)]),
      moved: nav.moved,
      addresses: siteAddresses,
      redirects: applied,
      base,
    };
    const href = (address: string, hash = "") =>
      AGENT_FILES.includes(address) || address.endsWith(".md")
        ? `${base}${address}${hash}`
        : `${addressWithBase(base, address)}${hash}`;

    let explorer: Explorer | null = null;
    try {
      explorer = await createExplorer({
        tree: edition.sources.telo.tree,
        checkout: edition.checkout,
        version: edition.sources.telo.version,
        cacheDirectory,
        catalog: edition.catalog,
        highlight: edition.highlight,
        writeData: writeStatic,
      });
    } catch (error) {
      problems.push({ severity: "error", where: "engine", message: (error as Error).message });
    }
    const explore = (body: ContentNode[], where: string, address: string) =>
      explorer?.explore(body, (message) => problems.push({ severity: "warning", where, message, address: href(address) }));
    const codes: { url: string; page: string; code: string; text: string }[] = [];

    /** Per page, the headings it no longer has that `redirects.yaml` sends elsewhere. */
    const forwards = new Map<string, Map<string, string>>();
    /** Where a heading leads once forwarded, or null when the page keeps it. */
    const forwardedHeading = (address: string, id: string): string | null => {
      const seen = new Set<string>();
      let at: string | null = null;
      for (let to = forwards.get(address)?.get(id); to !== undefined && !seen.has(to); ) {
        seen.add((at = to));
        const [next, hash] = to.split("#");
        to = hash === undefined ? undefined : forwards.get(next)?.get(hash);
      }
      return at;
    };
    const forwarded = (at: string): LinkRewrite => {
      if (/^https?:/.test(at)) return { href: at, companionHref: at };
      const [address, id] = at.split("#");
      const hash = id === undefined ? "" : `#${id}`;
      return {
        href: href(address, hash),
        companionHref: `${companionUrl(address)}${hash}`,
        anchor: id === undefined ? undefined : { address, id },
      };
    };

    const render = (source: SourceName, file: string, label: string, anchors?: TableAnchors): RenderedPage => {
      const tree = edition.sources[source].tree;
      const rewrite = (link: string, image: boolean): LinkRewrite => {
        const target = resolveLink(link, { source, file }, context, image);
        if (target.kind === "broken") return { problem: target.message };
        if (target.kind === "external") {
          return target.url === link ? {} : { href: target.url, companionHref: target.url };
        }
        if (target.kind === "asset") {
          const assetPath = `/_assets${base}/${target.source}/${target.file}`;
          const from = path.join(edition.sources[target.source].tree.directory, target.file);
          const to = path.join(staging, "static", assetPath);
          mkdirSync(path.dirname(to), { recursive: true });
          copyFileSync(from, to);
          return { href: assetPath, companionHref: `${ORIGIN}${assetPath}`, size: imageSize(from) };
        }
        const page = siteAddresses.has(target.address) && !target.address.includes(".");
        const id = page && target.hash ? decodeLinkPart(target.hash.slice(1)) : null;
        const moved = id === null ? null : forwardedHeading(target.address, id);
        if (moved !== null) return forwarded(moved);
        const companion = page ? companionUrl(target.address) : `${ORIGIN}${base}${target.address}`;
        return {
          href: href(target.address, target.hash),
          companionHref: `${companion}${target.hash}`,
          anchor: id === null ? undefined : { address: target.address, id },
        };
      };
      const own = nav.byPage.get(pageKey(source, file));
      return renderMarkdown({
        markdown: tree.read(file),
        fallbackTitle: label,
        versions: edition.versions,
        highlight: edition.highlight,
        decorate: anchors?.decorate,
        rewrite: (link, image) => {
          if (!link.startsWith("#") || link.length === 1) return rewrite(link, image);
          const id = decodeLinkPart(link.slice(1));
          if (id === null) return { problem: invalidLink(link) };
          const moved = own ? forwardedHeading(own, id) : null;
          if (moved !== null) return forwarded(moved);
          return { anchor: own ? { address: own, id } : undefined };
        },
      });
    };

    const report = (rendered: RenderedPage, key: string, address: string) => {
      for (const problem of rendered.problems) {
        problems.push({ severity: problem.severity, where: `${key}:${problem.line}`, message: problem.message, address: href(address) });
      }
    };

    // Render first: titles and heading ids are needed across pages.
    const rendered = new Map<string, RenderedPage>();
    const anchorsOf = new Map<string, TableAnchors>();
    const renderListed = (address: string, found: Parameters<typeof codeAnchors>[0]) => {
      const entry = nav.byAddress.get(address)!;
      const key = pageKey(entry.source, entry.file);
      const anchors =
        key === DIAGNOSTICS ? codeAnchors(found) : key === LIBRARY ? libraryAnchors(edition.catalog) : undefined;
      if (anchors) anchorsOf.set(address, anchors);
      rendered.set(address, render(entry.source, entry.file, entry.label, anchors));
    };
    for (const [address, entry] of nav.byAddress) {
      if (!edition.sources[entry.source].tree.files.has(entry.file)) continue;
      renderListed(address, (code, text) => codes.push({ url: href(address), page: "Diagnostics", code, text }));
    }
    // Which headings a page lacks is known once it is rendered; a page linking to one is rendered again.
    for (const [address, page] of rendered) {
      forwards.set(address, new Map(headingForwards(applied, address, page.ids, siteAddresses)));
    }
    for (const [address, page] of rendered) {
      if (page.anchors.some((a) => forwards.get(a.address)?.has(a.id))) renderListed(address, () => {});
    }
    for (const [address, page] of rendered) {
      const entry = nav.byAddress.get(address)!;
      report(page, pageKey(entry.source, entry.file), address);
    }
    for (const [address, page] of rendered) {
      const entry = nav.byAddress.get(address)!;
      await explore(page.body, pageKey(entry.source, entry.file), address);
    }
    const history = options.benchmarks();
    for (const [address, page] of rendered) {
      if (!fillBenchmarks(page.body, history)) continue;
      const entry = nav.byAddress.get(address)!;
      for (const failure of history?.failures ?? []) {
        problems.push({ severity: "warning", where: pageKey(entry.source, entry.file), message: `${failure} could not be loaded`, address: href(address) });
      }
    }
    if (explorer && explorer.manifests.found > 0 && explorer.manifests.explored === 0) {
      problems.push({
        severity: "error",
        where: "engine",
        message: `none of the ${explorer.manifests.found} manifests of telo ${edition.sources.telo.version} could be explored`,
      });
    }
    const indexPages = new Map<string, RenderedPage>();
    for (const { tab, index } of indexed) {
      const page = renderMarkdown({
        markdown: indexMarkdown(tab, (address) => rendered.get(address)),
        fallbackTitle: tab.label,
        versions: edition.versions,
        highlight: edition.highlight,
        rewrite: (link) => (link.startsWith("/") ? { href: href(link), companionHref: companionUrl(link) } : {}),
      });
      const companion = page.companion.replace("\n\n", () => `\n\n${index.description}\n\n`);
      indexPages.set(index.address, {
        ...page,
        description: index.description,
        summary: index.description,
        body: drawCards(page.body),
        companion,
        sections: [{ id: null, title: null, description: index.description, text: index.description }, ...page.sections],
      });
    }
    pageCount += rendered.size + indexPages.size;
    for (const [address, page] of rendered) {
      const entry = nav.byAddress.get(address)!;
      for (const anchor of page.anchors) {
        const target = rendered.get(anchor.address);
        if (target && !target.ids.has(anchor.id)) {
          problems.push({
            severity: "warning",
            where: `${pageKey(entry.source, entry.file)}:${anchor.line}`,
            message: `${anchor.address}#${anchor.id} has no such heading`,
            address: href(address),
          });
        }
      }
    }

    const tabOf = new Map<string, string>();
    for (const tab of nav.tabs) {
      for (const group of tab.groups) for (const entry of group.pages) tabOf.set(entry.address, tab.label);
    }
    const tabs = nav.tabs.map((tab, position) => ({
      label: tab.label,
      href: href(position === 0 ? "/" : (tab.index?.address ?? tab.groups[0].pages[0].address)),
    }));
    const sidebarOf = (label: string | null): SidebarGroup[] => {
      const position = Math.max(0, nav.tabs.findIndex((tab) => tab.label === label));
      const groups = (nav.tabs[position]?.groups ?? []).map((group) => ({
        label: group.label,
        collapsed: group.collapsed,
        pages: group.pages.map((entry) => ({ label: entry.label, href: href(entry.address) })),
      }));
      const first = position === 0 ? "/" : nav.tabs[position].index?.address;
      if (first !== undefined) {
        const overview = { label: "Overview", href: href(first) };
        if (groups[0] && groups[0].label === null) groups[0].pages.unshift(overview);
        else groups.unshift({ label: null, collapsed: false, pages: [overview] });
      }
      return groups;
    };
    const previewBanner = (address: string): Banner[] =>
      base
        ? [{
            tone: "info",
            text: `You are reading the preview of Telo ${preview}.`,
            link: {
              label: "Go to the documentation of the current release",
              href: navigation.editions[0].byAddress.has(address) ? address : "/",
            },
          }]
        : [];
    const banners = (address: string): Banner[] => [
      ...previewBanner(address),
      ...(mode === "dev"
        ? problems
            .filter((p) => p.address === href(address) || (p.address === undefined && p.severity === "error"))
            .map((p): Banner => ({ tone: "problem", text: `${p.where}  ${p.message}` }))
        : []),
    ];
    const chrome = (address: string, activeTab: string | null): Chrome => ({
      base,
      tabs,
      activeTab,
      sidebar: sidebarOf(activeTab),
      path: href(address),
      banners: banners(address),
      assistant: assistant === null ? null : { url: assistant, telo: edition.sources.telo.version },
    });
    /** Headings of a page that moved to another address. */
    const forwardOf = (address: string, headings: Set<string>): Record<string, string> | undefined => {
      const moved = headingForwards(applied, address, headings, siteAddresses);
      if (moved.length === 0) return undefined;
      return Object.fromEntries(
        moved.map(([heading, to]) => {
          const [target, hash] = to.split("#");
          return [heading, /^https?:/.test(to) ? to : href(target, hash ? `#${hash}` : "")];
        }),
      );
    };
    const footer = (source: SourceName): Footer => ({
      license: {
        name: SOURCE_REPOSITORIES[source].license,
        href: `${SOURCE_REPOSITORIES[source].url}/blob/${edition.sources[source].tag}/LICENSE`,
      },
    });

    const titles = new Map<string, number>();
    const tabTitles = new Map<string, number>();
    const count = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
    for (const [address, page] of rendered) {
      count(titles, page.title);
      count(tabTitles, `${tabOf.get(address)}/${page.title}`);
    }
    /** The `<title>`'s name for a page, unlike every other page's. */
    const documentTitle = (title: string, tab: string | null, label: string) => {
      if (!tab || (titles.get(title) ?? 0) < 2) return title;
      return `${(tabTitles.get(`${tab}/${title}`) ?? 0) > 1 ? label : title} (${tab})`;
    };
    const head = (address: string, title: string, description: string, tab: string | null, label = title): Head => ({
      title: `${documentTitle(title, tab, label)} | Telo docs`,
      ogTitle: title,
      description,
      canonical: url(address),
      ogType: "article",
      image: `${ORIGIN}/share.png`,
      noindex: base !== "",
      breadcrumbs: tab
        ? [
            { name: tab, url: `${ORIGIN}${tabs.find((t) => t.label === tab)!.href}` },
            { name: title },
          ]
        : null,
    });

    // Shown on every platform page, so read and reported once.
    let programs: string[] | null = null;
    const programsOfPlatform = () => {
      if (programs) return programs;
      const read = platformPrograms(edition.sources.platform.tree.read(PLATFORM_LEDGER));
      for (const unit of read.missing) {
        problems.push({ severity: "error", where: `platform:${PLATFORM_LEDGER}`, message: `${unit} has no version in ${PLATFORM_LEDGER}` });
      }
      return (programs = read.programs);
    };

    const agentPages = new Map<string, AgentPage>();
    for (const [address, entry] of nav.byAddress) {
      const tab = tabOf.get(address)!;
      const page = rendered.get(address);
      const platform = entry.source === "platform" && page ? programsOfPlatform() : null;
      writeView(href(address), {
        view: "page",
        head: head(address, page?.title ?? entry.label, page?.description ?? entry.label, tab, entry.label),
        chrome: chrome(address, tab),
        footer: footer(entry.source),
        crumb: tab,
        heading: page?.title ?? entry.label,
        lede: page?.summary ?? null,
        meta: page ? (platform ?? [`Telo ${edition.sources.telo.version}`]) : [],
        body: page?.body ?? [],
        forward: page ? forwardOf(address, page.ids) : undefined,
      });
      if (!page) continue;
      writeStatic(`${base}${address}.md`, page.companion);
      agentPages.set(address, {
        title: entry.label === "Overview" ? page.title : entry.label,
        description: page.description,
        url: companionUrl(address),
        markdown: page.companion,
      });
      if (!base) sitemapEntries.push({ url: url(address), lastmod: edition.sources[entry.source].tree.lastChanged(entry.file) });
    }

    for (const { tab, index } of indexed) {
      const { address } = index;
      const page = indexPages.get(address)!;
      writeView(href(address), {
        view: "page",
        head: head(address, page.title, page.description, null),
        chrome: chrome(address, tab.label),
        footer: footer("telo"),
        crumb: null,
        heading: page.title,
        lede: page.summary,
        meta: [],
        body: page.body,
        forward: forwardOf(address, page.ids),
      });
      writeStatic(`${base}${address}.md`, page.companion);
      agentPages.set(address, { title: page.title, description: page.description, url: companionUrl(address), markdown: page.companion });
      const listed = tab.groups.flatMap((group) => group.pages).filter((entry) => rendered.has(entry.address));
      const changed = listed.map((entry) => edition.sources[entry.source].tree.lastChanged(entry.file)).sort();
      if (!base) sitemapEntries.push({ url: url(address), lastmod: changed.at(-1) ?? "" });
    }

    // The docs home.
    const code = (source: string, lang: string | null, title: string | null): CodeBlockData => {
      const text = substituteVersions(source, edition.versions);
      return { lang, title, source: text, html: edition.highlight(text, lang) };
    };
    const homeMarkdown = home.homeMarkdown(companionUrl, (text) => substituteVersions(text, edition.versions));
    writeStatic(`${base}/index.md`, homeMarkdown);
    for (const link of home.HOME_LINKS) {
      if (!siteAddresses.has(link)) {
        problems.push({ severity: "error", where: "site/content/home.ts", message: `${link} is no address of the documentation`, address: href("/") });
      }
    }
    writeView(href("/"), {
      view: "home",
      head: {
        ...head("/", "Documentation", home.HOME_DESCRIPTION, null),
        title: "Telo documentation: APIs, screens and workflows",
        ogTitle: "Telo documentation: APIs, screens and workflows",
        ogType: "website",
      },
      chrome: chrome("/", nav.tabs[0]?.label ?? null),
      footer: footer("telo"),
      home: {
        title: home.HOME_TITLE,
        lede: home.HOME_DESCRIPTION,
        actions: home.HOME_ACTIONS.map((a) => ({ ...a, href: href(a.href) })),
        sample: { file: "hello.yaml", manifest: code(home.HOME_MANIFEST, "yaml", "hello.yaml"), terminal: code(home.HOME_TERMINAL, "console", null) },
        starts: home.HOME_STARTS.map((s) => ({ label: s.label, code: code(s.code, s.lang, null) })),
        builds: home.HOME_BUILDS.map((b) => ({ ...b, href: href(b.href) })),
        beyond: home.HOME_BEYOND.map((b) => ({ ...b, href: href(b.href) })),
      },
    });
    if (!base) sitemapEntries.unshift({ url: url("/"), lastmod: homeChanged(repositoryRoot) });

    const sections = nav.tabs.map((tab, position) => ({
      title: tab.label,
      pages: [
        ...(position === 0
          ? [{ title: "Documentation home", description: home.HOME_DESCRIPTION, url: companionUrl("/"), markdown: homeMarkdown }]
          : []),
        ...(tab.index ? [agentPages.get(tab.index.address)!] : []),
        ...tab.groups.flatMap((group) => group.pages.flatMap((e) => agentPages.get(e.address) ?? [])),
      ],
    }));
    writeStatic(`${base}/llms.txt`, llmsIndex(sections));
    writeStatic(`${base}/llms-full.txt`, llmsFull(sections));

    if (!base) {
      writeView("/404", {
        view: "not-found",
        head: { ...head("/404", "Page not found", "There is no page at this address.", null), noindex: true },
        chrome: { ...chrome("/404", null), sidebar: sidebarOf(null) },
        footer: footer("telo"),
      });
    }

    const records: SearchRecord[] = [
      {
        type: "page",
        title: "Documentation home",
        page: "Documentation",
        url: href("/"),
        description: home.HOME_DESCRIPTION,
        text: `${home.HOME_TITLE} ${home.HOME_DESCRIPTION}`,
      },
    ];
    for (const [address, page] of rendered) {
      const entry = nav.byAddress.get(address)!;
      const key = pageKey(entry.source, entry.file);
      records.push(...pageRecords(page.title, href(address), page.sections));
      if (key === CLI) records.push(...commandRecords(page.title, href(address), page.sections));
      if (key === LIBRARY) records.push(...kindRecords(page.title, href(address), edition.catalog, anchorsOf.get(address)!.ids));
    }
    for (const [address, page] of indexPages) records.push(...pageRecords(page.title, href(address), page.sections));
    records.push(...codes.map((c) => codeRecord(c.page, c.url, c.code, c.text)));
    search.push({ base, records });
    const names = exactNames(records, usualAliases(explorer?.imports ?? []));
    writeStatic(`${base}/search-names.json`, JSON.stringify(names));
    // The Ask panel highlights the manifests of an answer with the same grammar.
    if (assistant !== null) writeStatic(`${base}/telo.tmLanguage.json`, edition.sources.telo.tree.read(GRAMMAR));
    documents.push({
      names,
      documents: [
        { url: href("/"), title: "Documentation home", sections: documentSections(homeMarkdown) },
        ...[...rendered, ...indexPages].map(([address, page]) => ({
          url: href(address),
          title: page.title,
          sections: documentSections(page.companion),
        })),
      ],
    });

    if (mode === "dev") {
      for (const name of Object.keys(edition.sources) as SourceName[]) {
        const { tree } = edition.sources[name];
        for (const entry of nav.byAddress.values()) {
          if (entry.source === name) watched.add(path.join(tree.directory, entry.file));
        }
      }
      for (const { source: name, file, address } of previews) {
        watched.add(path.join(edition.sources[name].tree.directory, file));
        const page = render(name, file, file);
        report(page, pageKey(name, file), address);
        fillBenchmarks(page.body, history);
        await explore(page.body, pageKey(name, file), address);
        unlisted.push({ file, source: name, address });
        writeView(address, {
          view: "page",
          head: { ...head(address, page.title, page.description, null), noindex: true },
          chrome: {
            ...chrome(address, null),
            banners: [
              { tone: "info", text: `${name}:${file} is not in navigation.yaml yet.` },
              ...banners(address),
            ],
          },
          footer: footer(name),
          crumb: "Preview",
          heading: page.title,
          lede: page.summary,
          meta: [],
          body: page.body,
        });
      }
    }
  }

  for (const { line, message } of redirectProblems(redirects, answered)) {
    problems.push({ severity: "error", where: `redirects.yaml:${line}`, message });
  }

  writeStatic("/_redirects", redirectRules(applications));
  writeStatic("/_headers", headerRules({ editions: editions.map((e) => e.base) }));
  writeStatic("/sitemap.xml", sitemap(sitemapEntries));
  writeStatic("/robots.txt", ROBOTS);
  writeStatic("/code-colors.css", codeColorStyles());
  writeFileSync(path.join(staging, "paths.json"), JSON.stringify(addresses));
  mkdirSync(path.join(staging, "records"), { recursive: true });
  for (const [index, { records }] of search.entries()) {
    writeFileSync(
      path.join(staging, "records", index === 0 ? "current.json" : "next.json"),
      JSON.stringify({ telo: editions[index].sources.telo.version, origin: ORIGIN, records, ...documents[index] }),
    );
  }
  swapDirectory(staging, options.dataDirectory);
  return { problems, addresses, pageCount, unlisted, watched: [...watched], search };
}

function hasCommit(directory: string): boolean {
  try {
    git(directory, ["rev-parse", "--verify", "--quiet", "HEAD"]);
    return true;
  } catch (error) {
    // Status 1 is "no commit yet"; anything else is git failing.
    if ((error as { status?: number }).status === 1) return false;
    throw error;
  }
}

function homeChanged(repositoryRoot: string): string {
  const committed =
    isCheckout(repositoryRoot) && hasCommit(repositoryRoot)
      ? git(repositoryRoot, ["log", "-1", "--format=%cs", "--", "site/content/home.ts"]).trim()
      : "";
  return committed || new Date().toISOString().slice(0, 10);
}

/** Replaces the data directory as whole files, so a request never reads half of one. */
function swapDirectory(from: string, to: string): void {
  const old = `${to}.old`;
  rmSync(old, { recursive: true, force: true });
  mkdirSync(from, { recursive: true });
  try {
    renameSync(to, old);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  renameSync(from, to);
  rmSync(old, { recursive: true, force: true });
}
