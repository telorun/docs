# Telo documentation

The documentation of Telo: the static site `docs.telo.run`, and `docs-server`, the one application
behind its Ask panel (`ask.telo.run`) and its MCP server (`mcp.telo.run`). The site merges the Markdown pages of
[telo](https://github.com/telorun/telo) and [the platform](https://github.com/telorun/platform)
into one site. The pages stay in those repositories, beside the code they describe; this one holds
what joins them: the navigation, the addresses and the design.

## Preview

You need Node 22.18 or newer, pnpm and git.

```bash
pnpm install
pnpm run dev
```

The site is on http://localhost:4000, and answers only under a loopback name (`localhost`,
`127.0.0.1`, `[::1]`). A source with a checkout beside this repository (`../telo`,
`../platform`) is read from it, uncommitted changes included; a source without one is read from the
release `sources.yaml` pins. The command prints which is which:

```console
telo      ../telo        feature/tls  3 uncommitted changes
platform  studio-server 0.7.0  released
http://localhost:4000
```

`--source <name>=<directory>` reads a source from another directory, such as a worktree. It can be
repeated, and the names are `telo` and `platform`.

```bash
pnpm run dev --source telo=../telo-tls
```

When the telo checkout has its dependencies installed, `dev` first builds its engine, so a field
added in the same branch is understood by the manifests on the page.

Search works as in a build. Its index is made after the pages, at start and after each save; until
it is ready the search panel says "Indexing…". `--port <number>` serves the preview on another
port, with cache directories of its own, so two previews can run side by side.

The preview answers the redirects a build writes for the current release.

A saved page, navigation or redirect list shows in the browser without a restart. The preview never
stops on a problem: it is a banner on the page concerned and a line in the terminal. A new or
changed page that the navigation does not list yet opens at the address the terminal prints,
`/preview/<source>/<path>`.

## Build

```bash
pnpm run build
pnpm run build --source telo=../telo --source platform=../platform
```

The site is written to `site/build/client`: one HTML file per page holding its whole text, a `.md`
companion beside it, `llms.txt`, `llms-full.txt`, `sitemap.xml`, `robots.txt`, `404.html`, the
search index, and Cloudflare's `_redirects` and `_headers`.

`build` reads the pinned releases unless `--source` says otherwise, and needs no checkout. It fails
when the navigation lists a page no source has, when a page links to nothing, or when a redirect
leads to an address the site does not have. A heading that does not exist is a warning.

Pinned releases are cloned into `.cache/`, which can be deleted at any time.

## Files

| File | What it says |
| --- | --- |
| `sources.yaml` | The released versions the documentation is built from: `telo.current`, `telo.next` for an open release candidate, and `platform.studio-server`. |
| `navigation.yaml` | The only list of pages: the tabs, their groups, and each page as `{ label, page, address }`. A tab may have an `index:`. |
| `redirects.yaml` | Addresses that went away, one `old: new` line each. |
| `site/` | The site: React Router, prerendered to static files. |
| `docs-server/` | The Telo application behind Ask and the MCP server, with its index builder, image, chart, tests and fixed questions. |
| `wrangler.jsonc` | The Cloudflare deployment: static assets only, no Worker code. |
| `renovate.json5` | How `sources.yaml` follows the releases. |

### Adding a page

Add one line to a group of `navigation.yaml`:

```yaml
- { label: TLS, page: "telo:docs/guides/tls.md", address: /build/tls }
```

`page` is `<source>:<path in that repository>`. The address is exactly what is written; moving the
line to another group changes no address. When an address goes away, add it to `redirects.yaml`.

### An index page for a tab

A tab with an `index:` gets a page the site writes: a card for each page of the tab, under its group,
with the title and first sentences of that page. It is titled with the tab's label, and is where the
tab leads:

```yaml
- tab: Examples
  index: { address: /examples, description: "Runnable applications, from a first greeting to AI." }
  groups:
```

While `telo.next` is set to a candidate of a later version than `telo.current`, the site also holds
`/next/`, built from the candidate.

### Moving a page

When a release or a checkout moves a page, list its address twice, with the old path and the new:

```yaml
- { label: Overview, page: "telo:docs/guides/releases.md", address: /release }
- { label: Overview, page: "telo:docs/release/overview.md", address: /release }
```

Each version shows the path it has, and a link to the other path leads to the same address. A
version holding both is an error. Drop the old line once every version the site is built from
(`sources.yaml`) has the new path; nothing reports a line that is left.

A listed page that no version has fails the build, unless `redirects.yaml` takes its address, which
leaves a warning. A new page is listed once a pinned release holds it; until then the preview opens
it under `/preview/` on the branch that adds or changes it.

### Links in a page

A relative link to a page leads to that page's address; a relative link to any other file of the
repository leads to the file on GitHub at the pinned release, or on `main` when the source is a
checkout; `dev` opens a new or changed page under `/preview/`. A link to the other repository is
written as its `https://github.com/telorun/<name>/blob/main/<path>` address and resolves the same
way. `@<version>` after a `ghcr.io/telorun/` or `@telorun/` package is printed as the version that
package has in the release the page comes from.

A command that runs a file of telo names the `stable` branch, as in
`https://raw.githubusercontent.com/telorun/telo/stable/examples/hello-world/telo.yaml`, which works
wherever the page is read. The site prints it at the tag of the page's telo release.

## What a page gets by itself

Nothing is written in the Markdown for any of these:

- **A complete manifest**, a `yaml` block whose first document is a `Telo.Application` or a
  `Telo.Library`, is explorable: each name shows what it is, and a graph of the resources, or of the
  steps, stands beside it. The data is made at build time by the language server of the page's telo
  version.
- **A `bash` block followed directly by a `json`, `text`, `console` or unlabelled block** is one
  request-and-answer panel; several in a row are one panel with a choice.
- **Search** covers page sections, standard library kinds, CLI commands and diagnostic codes.
- **A `benchmark-results` block** draws the benchmark charts, with the results of the build and,
  where scripts run, the newest ones.
- **A two-column table whose first column is all code** is drawn as a list, each code on its own
  line with its description below.

## Search records

A build writes the one list search is made from to `.cache/site-data/records/current.json`, and
`next.json` while a candidate is open. It is not part of the site.

```json
{
  "telo": "0.150.0",
  "origin": "https://docs.telo.run",
  "records": [{ "type": "code", "title": "…", "page": "…", "url": "/reference/…#…", "description": "…", "text": "…" }]
}
```

The file also holds `names` (every code, command and kind name, for putting an exact query first) and
`documents` (each page's Markdown, cut at its headings), which `docs-server` indexes and serves.

`type` is `page`, `section`, `kind`, `command` or `code`; `url` is relative to `origin`. A `kind`
record also holds `kind: { id, module, ref, version, import, fields }`, with each field as
`{ name, type, required, description }`. `import` has no integrity pin: a release's sources do not
hold one; `docs-server`'s index build reads each from the registry.

## Ask and the MCP server

`docs-server/telo.yaml` is one application on one HTTP server, for both host names:

- `POST /answers` with `{ question, history, page, telo }` answers as an event stream of
  `text-delta`, `manifest`, `manifest-withheld`, `sources`, `done` and `error`. The assistant is
  `AI.AgentStream`; it shows a manifest only after `telo check` of the reader's telo version passed it.
  A manifest it withholds is named by telo's diagnostic codes, or by `MANIFEST_NOT_CHECKED` when
  `telo check` gave no verdict: an import not in the records, a file tag, a manifest that is not
  complete, too large or not YAML, more than 12 imports, another check running, or a failed check.
  A question for a telo version the image does not hold is answered from the current one, and the
  answer says so first.
- MCP at `/`, with the tools `search_documentation` and `get_documentation`. Neither needs the model,
  so both answer when the provider does not. A section over 32 KiB is read in parts: the reply lists
  what it left out, and `get_documentation` takes `part`, from 1.

Both read one SQLite index built from the site build's records, with the redirects of
`redirects.yaml`, and per telo version that release's CLI with the standard library warmed. Nothing
is loaded while it runs. Conversations are not stored. Logs hold counts, codes, section addresses, the
provider's error message when a model call fails and the error output of a failed manifest check; the
server writes no question to them.

### Connecting a coding agent

```bash
claude mcp add --transport http telo-docs https://mcp.telo.run
```

### Settings

| Variable | |
| --- | --- |
| `ANTHROPIC_API_KEY` | Required. The model and the prompt are written in `telo.yaml`; no setting changes the model. |
| `MODEL_ENDPOINT` | The Messages API, `https://api.anthropic.com/v1` by default. |
| `TRUSTED_PROXY_HOPS` | How many proxies stand in front, `0` by default. The daily question count follows the address the last one reports. |
| `PORT` | `8080` by default. |

`POST /answers` takes a browser request only from `https://docs.telo.run`; a request with another
`Origin` is refused before it is counted. Limits: 2,000 characters a question, 10 messages of
history, a 32 KiB body, six model calls, and in any 24 hours 50 questions per address (an IPv6 /64 is
one address) and 500 for everyone, counted in memory in the one replica. One manifest is checked at a
time.

The image's index and CLIs are in `data` beside the manifest; `DATA_DIR` moves them, for tests only.

### Running it locally

It needs a build of the site, for the records, and network access to the registry for the index.
Building the index takes several minutes: it loads every standard library module.

```bash
pnpm run build
pnpm --filter ./docs-server run index
```

With a key:

```bash
ANTHROPIC_API_KEY=sk-ant-… pnpm --filter ./docs-server run start
```

Without one, a scripted model stands in for the provider. Run it in one terminal:

```bash
docs-server/data/telo/<version>/cli/node_modules/.bin/telo docs-server/tests/__fixtures__/scripted-model.yaml
```

and the server in another:

```bash
ANTHROPIC_API_KEY=unused MODEL_ENDPOINT=http://127.0.0.1:8090/v1 pnpm --filter ./docs-server run start
```

The scripted model searches, names a section and answers; a question holding `scenario:manifest`,
`scenario:withheld`, `scenario:provider-error` or `scenario:nosources` shows that case. To use the
Ask panel against either, start the preview with the server's address:

```bash
ASK_URL=http://localhost:8080 pnpm run dev
```

The preview then serves `/answers` itself and forwards it there as `https://docs.telo.run`.

`ASK_URL` is the site's one setting for Ask. A build sends questions to `https://ask.telo.run` unless
it says otherwise, and an empty value hides Ask. `dev` hides Ask unless it is set, to any `http` or
`https` address.

### Checks

```bash
pnpm --filter ./docs-server run test   # builds a small index, then the Node and Telo tests (needs helm)
pnpm --filter ./docs-server run ask-questions --server http://127.0.0.1:8080
```

`docs-server/questions/questions.yaml` holds real questions, some the documentation does not
answer, each with the section its answer must link. Run them against a server with a real key before
launch and before a change of model or prompt ships. They spend the day's question count.

### Image and chart

A merge to `main` builds `ghcr.io/telorun/docs-server` from that build's records, deploys the site,
then publishes `oci://ghcr.io/telorun/charts/docs-server` with the same version, which only rises. A
pull request that changes what goes into the image builds it too, and pushes nothing.

The image is a pinned `node` base, the server's dependencies from its lockfile, and per telo version
`@telorun/cli` at that exact version. The CLI ships no lockfile, so the versions of what it depends
on are the newest its ranges allow when the image is built.

The pod asks for 768 MiB and is limited to 1792 MiB: the server takes about 430, and the one manifest
check that runs at a time about 1024 at its heap cap of 768 MB. A rollout starts the new pod first and
keeps the old one serving for 10 seconds more.
The operator provides:

- an Anthropic API key with a spend cap, in a Secret,
- DNS records and certificates for `ask.telo.run` and `mcp.telo.run`,
- a `HelmRelease` naming the chart's open range once:

```yaml
apiVersion: helm.toolkit.fluxcd.io/v2
kind: HelmRelease
metadata: { name: docs-server, namespace: telo-docs }
spec:
  interval: 5m
  chart:
    spec:
      chart: docs-server
      version: ">=0.1.0"
      sourceRef: { kind: HelmRepository, name: telorun-charts }
  values:
    model:
      apiKey: { existingSecret: { name: docs-server } }
    trustedProxyHops: 2
    httpRoute:
      enabled: true
      hostnames: [ask.telo.run, mcp.telo.run]
      parentRefs:
        - { name: gateway, namespace: istio-ingress, sectionName: https-ask-telo-run }
        - { name: gateway, namespace: istio-ingress, sectionName: https-mcp-telo-run }
```

Set up once: make the `docs-server` package and the `charts/docs-server` package public in GHCR, or
give the cluster a pull secret.

## Redirects

`redirects.yaml` holds `old: new` lines. The build writes them to `_redirects` as 301s, each with
its `.md` companion. A line whose left side is a listed page applies only in a version without that
page, and a line leading to such an address is written to lead straight to the end. A line may name
a heading (`/release/modules#signing: /release/signing`): a server never sees a heading, so the page
left at the address sends the reader on, in a version whose page lacks the heading. While no release
candidate is open, `/next/…` answers 302 to the current page.

## Checks

```bash
pnpm run typecheck
pnpm test
pnpm run build && pnpm run check:addresses
pnpm --filter ./docs-server run test
```

`check:addresses` compares `navigation.yaml` and `redirects.yaml` with the merge base with
`origin/main` and fails when an address has no page and no redirect any more. It then serves the
built site with Cloudflare's local runtime and requests every address: each must answer 200, or one
redirect that leads straight to a 200, and an unknown address 404.

## Deployment

CI builds, checks and tests every pull request. A merge to `main` then pushes the `docs-server`
image, deploys the build to Cloudflare Workers static assets (the deployment `docs` on
`docs.telo.run`) and publishes the chart, each step only after the one before: a failed build or
docs-server test leaves the site and the chart as they were.

Set up once:

1. In Cloudflare, create an API token from the **Edit Cloudflare Workers** template, limited to the
   account and the `telo.run` zone.
2. In the repository's settings, create the environment `production`, admit only the branch `main`
   to it, and add the secrets `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID` (the
   account ID shown on the Workers overview).
3. The first deploy creates the custom domain `docs.telo.run` from `wrangler.jsonc`; the
   `telo.run` zone has to be on the same account and have no other record for `docs`.
4. Require the checks **Build and check** and **Test docs-server** on `main`.

### When docs-server serves

Ask is hidden until the repository variable `ASK_URL` is set, which the deploy's build reads. Once
`ask.telo.run` answers, set it to `https://ask.telo.run` in the repository's settings and re-run the
latest CI run on `main`.

### Indexing

Search engines index the site. `/next/` pages, the `.md` companions and the agent files are served
unindexed.

## Renovate

`.github/workflows/renovate.yml` runs Renovate every hour on one file, `sources.yaml`: telo's newest
final release for `telo.current`, the newest release including candidates for `telo.next`, and the
platform's newest `apps/studio-server@<version>` tag. A pull request whose checks pass merges
itself.

Set up once:

1. Create a GitHub App with read and write access to contents, pull requests, issues, checks and
   commit statuses, install it on the repository, and set the variable `RENOVATE_APP_ID` and the
   secret `RENOVATE_APP_PRIVATE_KEY`.
2. Require the checks **Build and check** and **Test docs-server** on `main` (see Deployment).
3. Put the maintainer's login in `assignees` of `renovate.json5`: it is who a pull request whose
   build fails is assigned to, and it is empty now.

## License

MIT.
