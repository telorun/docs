import type { Footer } from "../page-model.ts";

const LINKS = [
  { label: "telo.run", href: "https://telo.run" },
  { label: "Modules", href: "https://hub.telo.run" },
  { label: "Studio", href: "https://studio.telo.run" },
  { label: "GitHub", href: "https://github.com/telorun/telo" },
];

export function SiteFooter({ footer }: { footer: Footer }) {
  return (
    <footer className="mt-20 border-t border-border pt-5 text-sm text-muted-foreground">
      <p>
        Copyright © CodeNet Sp. z o.o. Released under the{" "}
        <a className="underline underline-offset-4 hover:text-foreground" href={footer.license.href}>
          {footer.license.name}
        </a>
        .
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-5">
        {LINKS.map((link) => (
          <li key={link.href}>
            <a className="hover:text-foreground" href={link.href}>
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </footer>
  );
}
