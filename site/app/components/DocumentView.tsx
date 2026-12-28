import type { Banner, ViewData } from "../page-model.ts";
import { HomeView } from "./HomeView.tsx";
import { PageBody } from "./PageBody.tsx";
import { Sidebar } from "./Sidebar.tsx";
import { SiteFooter } from "./SiteFooter.tsx";
import { SiteHeader } from "./SiteHeader.tsx";

function Banners({ banners }: { banners: Banner[] }) {
  return banners.map((banner) => (
    <p key={banner.text} className="banner" data-tone={banner.tone} role={banner.tone === "problem" ? "alert" : undefined}>
      {banner.text}{" "}
      {banner.link && <a href={banner.link.href}>{banner.link.label}</a>}
    </p>
  ));
}

export function DocumentView({ view }: { view: ViewData }) {
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <SiteHeader chrome={view.chrome} />
      <div className="gutter shell">
        <nav className="sidebar" aria-label="Pages" data-state="closed">
          <Sidebar groups={view.chrome.sidebar} path={view.chrome.path} />
        </nav>
        <main id="main" tabIndex={-1} className="min-w-0 py-7 outline-none wide:py-10">
          <Banners banners={view.chrome.banners} />
          {view.view === "home" ? (
            <HomeView home={view.home} />
          ) : view.view === "page" ? (
            <article>
              {view.forward && <div hidden data-forward={JSON.stringify(view.forward)} />}
              {view.crumb && <p className="mb-2 text-sm font-medium text-primary">{view.crumb}</p>}
              <h1>{view.heading}</h1>
              {view.lede && <p className="lede">{view.lede}</p>}
              <ul className="mt-4 mb-8 flex flex-wrap gap-x-5 gap-y-1 text-[13.5px] text-muted-foreground">
                {view.meta.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <PageBody body={view.body} />
            </article>
          ) : (
            <>
              <h1>Page not found</h1>
              <p className="lede">
                There is no page at this address. <a className="text-primary underline" href="/">Go to the documentation home</a>.
              </p>
            </>
          )}
          <SiteFooter footer={view.footer} />
        </main>
      </div>
    </>
  );
}
