// @ts-check
import { defineConfig, envField, fontProviders } from "astro/config";
import vercel from "@astrojs/vercel";

// The page's one home address, with a trailing slash. Both deployments below name it in
// canonical, share links and the sitemap, so the two copies don't compete in search.
// To make Vercel the home, put its address here — this line is all there is to change.
const HOME = "https://tjsrjs8282.github.io/HollowKnight/";

// Two deploy targets from one codebase:
// - default (Vercel): static page + the Seer as an on-demand function at /api/seer
// - DEPLOY_TARGET=pages: plain static files under /HollowKnight for GitHub Pages,
//   where the Seer falls back to its built-in answers
const pages = process.env.DEPLOY_TARGET === "pages";

/** @type {import("astro").AstroIntegration} */
const seerRoute = {
  name: "seer-route",
  hooks: {
    "astro:config:setup": ({ command, injectRoute, updateConfig }) => {
      injectRoute({ pattern: "/api/seer", entrypoint: "./src/server/seer.ts", prerender: false });
      // Every picture is made at build time, but Astro would still publish its resizer at
      // /_image, where anyone could keep the function busy. The dev server does need it.
      if (command === "build") updateConfig({ image: { endpoint: { entrypoint: "./src/server/no-images.ts" } } });
    },
  },
};

export default defineConfig({
  site: HOME,
  base: pages ? "/HollowKnight" : undefined,
  output: "static",
  // The Seer gives up on Gemini after 18 seconds; nothing here may run much longer.
  adapter: pages ? undefined : vercel({ maxDuration: 30 }),
  integrations: pages ? [] : [seerRoute],
  compressHTML: true,
  devToolbar: { enabled: false },

  env: {
    schema: {
      GEMINI_API_KEY: envField.string({ context: "server", access: "secret", optional: true }),
      GEMINI_MODEL: envField.string({ context: "server", access: "public", optional: true, default: "gemini-3.5-flash-lite" }),
    },
  },

  fonts: [
    {
      name: "Cinzel",
      cssVariable: "--font-display",
      provider: fontProviders.google(),
      // Variable font: one file per subset covers every weight we use.
      weights: ["400 700"],
      styles: ["normal"],
      subsets: ["latin"],
      // No generic fallback here: Cinzel has no Hangul, so the stack must fall
      // through to Noto Serif KR (see --font-display-stack), not to system serif.
      fallbacks: [],
    },
    {
      name: "Noto Serif KR",
      cssVariable: "--font-serif",
      provider: fontProviders.google(),
      // Hangul ships as ~120 unicode-range slices; a variable weight range keeps
      // that to one @font-face per slice instead of one per slice per weight.
      weights: ["400 700"],
      styles: ["normal"],
      fallbacks: ["Batang", "AppleMyungjo", "serif"],
    },
  ],

  image: {
    responsiveStyles: false,
  },

  // What the page may load and run, as a <meta> because GitHub Pages sends no headers of
  // ours. The build adds a hash for each of our scripts, so code slipped in from outside
  // doesn't run. A new outside address has to be added here; `astro dev` ignores all this.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:", // the film grain in global.css
        "frame-src https://www.youtube-nocookie.com",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
      // style="--accent:…" is set all over the markup.
      styleDirective: { resources: ["'self'", "'unsafe-inline'"] },
    },
  },
  // There is no Markdown here; left on, its highlighter makes every build warn about the policy.
  markdown: { syntaxHighlight: false },

  vite: {
    // Whether /api/seer exists in this build (false on GitHub Pages).
    define: { __SEER_ONLINE__: JSON.stringify(!pages) },
    build: {
      // GSAP + Lenis land in one shared chunk; the page itself stays tiny.
      chunkSizeWarningLimit: 700,
    },
  },
});
