import type { APIRoute } from "astro";

/** One page, one address (HOME in astro.config.mjs) — the file to hand to Search Console. */
export const GET: APIRoute = ({ site }) =>
  new Response(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${site}</loc></url>
</urlset>
`,
    { headers: { "Content-Type": "application/xml" } },
  );
