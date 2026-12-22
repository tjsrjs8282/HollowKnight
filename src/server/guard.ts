/**
 * What stands between the open internet and the Gemini key.
 * Web APIs only, so `npm test` runs it in plain Node.
 */
const WINDOW_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Did this page's own script send it? A browser puts Origin on every POST, so a
 * missing one (or the "null" of a sandboxed frame) is not this page.
 */
export function fromThisSite(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin") ?? "";
  if ((fetchSite && fetchSite !== "same-origin") || !URL.canParse(origin)) return false;
  return new URL(origin).host === new URL(request.url).host;
}

/** The only field of a small JSON body, trimmed — or null when the body is anything else. */
export async function readOnlyField(request: Request, field: string, maxBytes: number): Promise<string | null> {
  if (!request.headers.get("content-type")?.startsWith("application/json") || !request.body) return null;
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  try {
    for await (const chunk of request.body) {
      size += chunk.byteLength;
      if (size > maxBytes) return null;
      text += decoder.decode(chunk, { stream: true });
    }
    const data: unknown = JSON.parse(text);
    if (!data || typeof data !== "object" || Object.keys(data).join() !== field) return null;
    const value: unknown = Object.values(data)[0];
    return typeof value === "string" ? value.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Per visitor in ten minutes and in a day, and for everybody in a day. Only accepted
 * requests are kept, so a flood of addresses can neither outgrow the daily total nor
 * push anyone's count out. The counts live in one server instance and start again
 * with it: they slow an abuser down, the key's own quota is what stops the bill.
 */
export function createLimiter(limits: { visitorPerWindow: number; visitorPerDay: number; everyonePerDay: number }) {
  const visitors = new Map<string, number[]>();
  let day = 0;
  let total = 0;

  return (address: string): boolean => {
    const now = Date.now();
    const today = Math.floor(now / DAY_MS);
    if (today !== day) {
      day = today;
      total = 0;
      visitors.clear();
    }
    // One IPv6 line comes with billions of addresses: count the network, not the address.
    const visitor = address.includes(":") ? address.split(":", 4).join(":") : address;
    const times = visitors.get(visitor) ?? [];
    const recent = times.filter((t) => now - t < WINDOW_MS).length;
    if (total >= limits.everyonePerDay || times.length >= limits.visitorPerDay || recent >= limits.visitorPerWindow) return false;
    visitors.set(visitor, [...times, now]);
    total++;
    return true;
  };
}
