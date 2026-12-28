import type { HomeContent } from "../page-model.ts";
import { CodeBlock } from "./CodeBlock.tsx";
import { InstallTabs } from "./InstallTabs.tsx";

export function HomeView({ home }: { home: HomeContent }) {
  return (
    // The column is narrower than the window while the Ask panel is docked, so the grids ask both.
    <div className="@container">
      <section className="grid grid-cols-[minmax(0,1fr)] items-center gap-11 xl:@min-[900px]:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div>
          <h1>{home.title}</h1>
          <p className="lede">{home.lede}</p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {home.actions.map((action) => (
              <a key={action.href} href={action.href} className={action.primary ? "button button-primary" : "button"}>
                {action.label}
              </a>
            ))}
          </div>
        </div>
        <div className="min-w-0">
          <CodeBlock code={home.sample.manifest} />
          <CodeBlock code={home.sample.terminal} />
        </div>
      </section>

      <h2 className="section-title">Get started</h2>
      <div data-island="install">
        <InstallTabs choices={home.starts.map((start) => ({ label: start.label, html: start.code.html }))} />
      </div>

      <h2 className="section-title">What do you want to build?</h2>
      <ul className="border-t border-border">
        {home.builds.map((build) => (
          <li key={build.title} className="border-b border-border">
            <a href={build.href} className="group grid gap-x-6 gap-y-1 py-4 wide:@min-[580px]:grid-cols-[180px_minmax(0,1fr)_auto]">
              <b className="font-semibold group-hover:text-primary">{build.title}</b>
              <span className="text-muted-foreground">{build.text}</span>
              <code className="text-sm text-muted-foreground">examples/{build.example}</code>
            </a>
          </li>
        ))}
      </ul>

      <h2 className="section-title">Beyond a single application</h2>
      <div className="grid gap-8 wide:@min-[580px]:grid-cols-3">
        {home.beyond.map((item) => (
          <div key={item.title}>
            <h3 className="mb-1 font-semibold">{item.title}</h3>
            <p className="mb-2 text-[15px] text-muted-foreground">{item.text}</p>
            <a href={item.href} className="text-primary underline-offset-4 hover:underline">
              {item.link}
            </a>
          </div>
        ))}
      </div>
    </div>
  );
}
