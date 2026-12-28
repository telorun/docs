import type { Head } from "./page-model.ts";

export function headTags(head: Head) {
  return [
    { title: head.title },
    { name: "description", content: head.description },
    { tagName: "link" as const, rel: "canonical", href: head.canonical },
    { property: "og:type", content: head.ogType },
    { property: "og:title", content: head.ogTitle },
    { property: "og:description", content: head.description },
    { property: "og:url", content: head.canonical },
    { property: "og:image", content: head.image },
    ...(head.noindex ? [{ name: "robots", content: "noindex" }] : []),
    ...(head.breadcrumbs
      ? [
          {
            "script:ld+json": {
              "@context": "https://schema.org",
              "@type": "BreadcrumbList",
              itemListElement: head.breadcrumbs.map((crumb, index) => ({
                "@type": "ListItem",
                position: index + 1,
                name: crumb.name,
                ...(crumb.url ? { item: crumb.url } : {}),
              })),
            },
          },
        ]
      : []),
  ];
}
