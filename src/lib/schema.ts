import { STORES } from "../data/stores";

const teamCherry = { "@type": "Organization", name: "Team Cherry", url: "https://www.teamcherry.com.au/" };

/**
 * JSON-LD so search engines and AI answers introduce the page correctly: an unofficial
 * fan page *about* two games. Only what a visitor can read on the page — no price,
 * rating or offer, and nothing that would pass for Team Cherry's own site.
 */
export function pageSchema({ home, title, description }: { home: string; title: string; description: string }): string {
  const graph = [
    {
      "@type": "WebSite",
      "@id": `${home}#website`,
      url: home,
      name: "신성둥지로의 하강",
      alternateName: "할로우 나이트 비공식 팬 페이지",
      description: "Team Cherry와 관계없는 비영리 팬 프로젝트입니다.",
      inLanguage: "ko",
    },
    {
      "@type": "WebPage",
      "@id": `${home}#webpage`,
      url: home,
      name: title,
      description,
      inLanguage: "ko",
      isPartOf: { "@id": `${home}#website` },
      about: [
        {
          "@type": "VideoGame",
          name: "Hollow Knight",
          alternateName: "할로우 나이트",
          datePublished: "2017",
          publisher: teamCherry,
          sameAs: STORES.hollowKnight[0].href,
        },
        {
          "@type": "VideoGame",
          name: "Hollow Knight: Silksong",
          alternateName: "할로우 나이트: 실크송",
          datePublished: "2025-09-04",
          publisher: teamCherry,
          sameAs: STORES.silksong[0].href,
        },
      ],
    },
  ];
  // "<" is escaped so that no text can close the script tag early.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replaceAll("<", "\\u003c");
}
