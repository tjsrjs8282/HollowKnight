import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { afterEach, beforeEach, test } from "node:test";

// The route reads its key from Astro's virtual env module; plain Node gets these instead.
const env = (key: string) => `export const GEMINI_API_KEY = ${JSON.stringify(key)}; export const GEMINI_MODEL = "test-model";`;
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "astro:env/server"
      ? { url: `data:text/javascript,${encodeURIComponent(env(context.parentURL?.endsWith("?no-key") ? "" : "test-key"))}`, shortCircuit: true }
      : next(specifier, context),
});

type Route = (context: { request: Request; clientAddress: string }) => Promise<Response> | Response;
/** Every copy (told apart by its query) starts with empty counters, like a fresh server instance. */
const load = async (copy: string) => (await import(`./seer.ts?${copy}`)) as unknown as { POST: Route; ALL: Route };

const PAGE = "https://fan-page.example";
const fromPage = { Origin: PAGE, "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin" };
let visitors = 0;
const newVisitor = () => `203.0.113.${++visitors}`;

const ask = (seer: { POST: Route }, body: unknown, headers: Record<string, string> = fromPage, clientAddress = newVisitor()) =>
  seer.POST({
    request: new Request(`${PAGE}/api/seer`, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }),
    clientAddress,
  });

const gemini = (...parts: Array<{ text: string; thought?: boolean }>) => Response.json({ candidates: [{ content: { parts } }] });
let upstream: Array<{ url: string; init: RequestInit }> = [];
let reply: () => Response | Promise<Response>;
const realFetch = globalThis.fetch;

beforeEach(() => {
  upstream = [];
  reply = () => gemini({ text: "…꿈이 보이는구나." });
  globalThis.fetch = async (url, init) => {
    upstream.push({ url: String(url), init: init! });
    return reply();
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("answers a question asked from this page", async () => {
  const res = await ask(await load("answers"), { question: "창백한 왕은 누구인가요?" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { answer: "…꿈이 보이는구나." });
  assert.equal(upstream.length, 1);
  assert.equal(new Headers(upstream[0].init.headers).get("x-goog-api-key"), "test-key");
  assert.ok(!upstream[0].url.includes("test-key"));
});

test("refuses anything that was not sent by this page", async () => {
  const seer = await load("origin");
  const { Origin: _, ...noOrigin } = fromPage;
  for (const [name, headers] of Object.entries({
    "no Origin": noOrigin,
    "Origin: null": { ...fromPage, Origin: "null" },
    "another site": { ...fromPage, Origin: "https://elsewhere.example" },
    "a lookalike host": { ...fromPage, Origin: `${PAGE}.elsewhere.example` },
    "not a URL": { ...fromPage, Origin: "fan-page.example" },
    "the browser says cross-site": { ...fromPage, "Sec-Fetch-Site": "cross-site" },
  })) {
    const res = await ask(seer, { question: "창백한 왕은 누구인가요?" }, headers);
    assert.equal(res.status, 403, name);
  }
  assert.equal(upstream.length, 0);
});

test("takes one short question as JSON and nothing else", async () => {
  const seer = await load("shape");
  for (const [name, body, headers] of [
    ["not JSON", "창백한 왕", fromPage],
    ["the wrong content type", JSON.stringify({ question: "창백한 왕" }), { ...fromPage, "Content-Type": "text/plain" }],
    ["an array", ["창백한 왕"], fromPage],
    ["null", "null", fromPage],
    ["not a string", { question: { text: "창백한 왕" } }, fromPage],
    ["extra fields", { question: "창백한 왕", model: "a-bigger-one" }, fromPage],
    ["too short", { question: " 왕 " }, fromPage],
    ["too long", { question: "왕".repeat(301) }, fromPage],
    ["a huge body", { question: "왕".repeat(100_000) }, fromPage],
  ] as const) {
    const res = await ask(seer, body, headers);
    assert.equal(res.status, 400, name);
  }
  assert.equal(upstream.length, 0);
});

test("a visitor gets ten questions in ten minutes and thirty in a day", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1) });
  const seer = await load("visitor");
  const visitor = newVisitor();
  const burst = async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await ask(seer, { question: "역병은 어디서 왔나요?" }, fromPage, visitor)).status);
    return statuses.filter((s) => s === 200).length;
  };
  assert.equal(await burst(), 10);
  assert.equal((await ask(seer, { question: "역병은 어디서 왔나요?" })).status, 200, "somebody else is still welcome");
  t.mock.timers.tick(11 * 60 * 1000);
  assert.equal(await burst(), 10);
  t.mock.timers.tick(11 * 60 * 1000);
  assert.equal(await burst(), 10);
  t.mock.timers.tick(11 * 60 * 1000);
  assert.equal(await burst(), 0, "thirty is enough for one day");
  t.mock.timers.tick(24 * 60 * 60 * 1000);
  assert.equal(await burst(), 10);
});

test("one IPv6 line is one visitor, whatever address it picks", async () => {
  const seer = await load("ipv6");
  const from = async (address: string) => (await ask(seer, { question: "역병은 어디서 왔나요?" }, fromPage, address)).status;
  for (let i = 1; i <= 10; i++) assert.equal(await from(`2001:db8:1:2:${i}::1`), 200);
  assert.equal(await from("2001:db8:1:2:ffff::1"), 429);
  assert.equal(await from("2001:db8:1:3::1"), 200);
});

test("everybody together stops at the daily total, however many addresses they use", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 0, 1) });
  const seer = await load("total");
  let answered = 0;
  for (let i = 0; i < 6000; i++) if ((await ask(seer, { question: "역병은 어디서 왔나요?" }, fromPage, `198.51.${i >> 8}.${i & 255}`)).status === 200) answered++;
  assert.equal(answered, 300);
  assert.equal(upstream.length, 300);
  t.mock.timers.tick(24 * 60 * 60 * 1000);
  assert.equal((await ask(seer, { question: "역병은 어디서 왔나요?" })).status, 200);
});

test("the answer is plain, short and without the model's thoughts", async () => {
  const seer = await load("answer");
  reply = () => gemini({ text: "속으로 하는 생각", thought: true }, { text: `**${"꿈".repeat(5000)}**` });
  const { answer } = (await (await ask(seer, { question: "실크송 이야기를 들려주세요" })).json()) as { answer: string };
  assert.match(answer, /^꿈+…$/);
  assert.ok(answer.length <= 601);
});

test("an upstream failure never shows its details", async () => {
  const seer = await load("failure");
  const secret = "API key test-key was rejected for project 1234";
  for (const [name, answer, status] of [
    ["an error status", () => Response.json({ error: { message: secret } }, { status: 400 }), 502],
    ["over quota", () => Response.json({ error: { message: secret } }, { status: 429 }), 429],
    ["a dropped connection", () => Promise.reject(new Error(secret)), 502],
    ["a page instead of JSON", () => new Response(`<html>${secret}</html>`), 502],
    ["a blocked prompt", () => Response.json({ promptFeedback: { blockReason: secret } }), 502],
  ] as const) {
    reply = answer;
    const res = await ask(seer, { question: "창백한 왕은 누구인가요?" });
    const text = await res.text();
    assert.equal(res.status, status, name);
    assert.match(text, /^\{"error":"[a-z_]+"\}$/, name);
  }
});

test("without a key nothing is called", async () => {
  const res = await ask(await load("no-key"), { question: "창백한 왕은 누구인가요?" });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: "not_configured" });
  assert.equal(upstream.length, 0);
});

test("other methods are told to POST", async () => {
  const { ALL } = await load("methods");
  const res = await ALL({ request: new Request(`${PAGE}/api/seer`), clientAddress: newVisitor() });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("Allow"), "POST");
});
