import type { APIRoute } from "astro";

/** Takes the place of Astro's on-demand image resizer in the deployed function (see astro.config.mjs). */
export const prerender = false;

export const ALL: APIRoute = () => new Response(null, { status: 404 });
