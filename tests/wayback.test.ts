import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SqliteStore, getStore, setStore } from "@/server/db/sqlite";
import { clearRobotsCache, isAllowedByRules, parseRobots } from "@/server/services/robots";
import { applyCachedArchives, archiveFor, enrichWithArchives, isPublicHttpUrl } from "@/server/services/wayback";
import { mk } from "./fixtures";

type Handler = (url: string, init?: RequestInit) => { status?: number; body?: unknown; text?: string } | "hang";

function stubFetch(handler: Handler) {
  const calls: { url: string; method: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET" });
      const r = handler(url, init);
      if (r === "hang")
        return new Promise<Response>((_res, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted"))));
      return new Response(r.text ?? (r.body === undefined ? "" : JSON.stringify(r.body)), { status: r.status ?? 200 });
    }),
  );
  return calls;
}

const SNAPSHOT = { archived_snapshots: { closest: { available: true, url: "http://web.archive.org/web/2020/https://dead.example/gone" } } };
const NONE = { archived_snapshots: {} };

const deadSite: Handler = (url, init) => {
  if (url.endsWith("/robots.txt")) return { status: 404 };
  if (url.startsWith("https://archive.org/wayback/available")) return { body: SNAPSHOT };
  if (init?.method === "HEAD") return { status: 404 };
  return { status: 200 };
};

beforeEach(() => {
  setStore(new SqliteStore(":memory:"));
  clearRobotsCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  setStore(undefined);
});

describe("archive fallback", () => {
  it("returns an https Wayback copy for a dead (404) URL", async () => {
    const calls = stubFetch(deadSite);
    const archived = await archiveFor("https://dead.example/gone");
    expect(archived).toBe("https://web.archive.org/web/2020/https://dead.example/gone");
    expect(calls.some((c) => c.method === "HEAD")).toBe(true);
  });

  it.each([410, 402, 403])("treats HTTP %i as dead/paywalled", async (status) => {
    stubFetch((url, init) => (init?.method === "HEAD" ? { status } : deadSite(url, init)));
    expect(await archiveFor("https://dead.example/x")).toContain("web.archive.org");
  });

  it("caches outcomes: a live URL is not re-checked", async () => {
    const calls = stubFetch((url, init) => (init?.method === "HEAD" ? { status: 200 } : deadSite(url, init)));
    expect(await archiveFor("https://live.example/page")).toBeNull();
    const before = calls.length;
    expect(await archiveFor("https://live.example/page")).toBeNull();
    expect(calls.length).toBe(before);
    expect(getStore().getWayback("https://live.example/page", 100)).toEqual({ archivedUrl: null, dead: false });
  });

  it("returns null (but remembers dead) when no snapshot exists", async () => {
    stubFetch((url, init) => (url.includes("wayback/available") ? { body: NONE } : deadSite(url, init)));
    expect(await archiveFor("https://dead.example/none")).toBeNull();
    expect(getStore().getWayback("https://dead.example/none", 100)?.dead).toBe(true);
  });

  it("does not cache a dead link when the Wayback lookup itself fails", async () => {
    stubFetch((url, init) => (url.includes("wayback/available") ? { status: 503 } : deadSite(url, init)));
    expect(await archiveFor("https://dead.example/flaky")).toBeNull();
    expect(getStore().getWayback("https://dead.example/flaky", 100)).toBeNull();
  });

  it("makes no direct request when robots.txt disallows it", async () => {
    const calls = stubFetch((url) => (url.endsWith("/robots.txt") ? { text: "User-agent: *\nDisallow: /private" } : { status: 404 }));
    expect(await archiveFor("https://dead.example/private/doc")).toBeNull();
    expect(calls.filter((c) => c.method === "HEAD")).toHaveLength(0);
  });

  it("never fetches loopback or private addresses", async () => {
    const calls = stubFetch(() => ({ status: 404 }));
    for (const u of ["http://localhost/x", "http://127.0.0.1/x", "http://192.168.1.5/x", "http://10.0.0.1/", "http://169.254.169.254/latest", "http://[::1]/", "ftp://a.com/x"]) {
      expect(isPublicHttpUrl(u)).toBe(false);
      expect(await archiveFor(u)).toBeNull();
    }
    expect(calls).toHaveLength(0);
    expect(isPublicHttpUrl("https://example.com/a")).toBe(true);
  });

  it("does not cache or mark dead on a timeout (inconclusive)", async () => {
    vi.useFakeTimers();
    stubFetch((url, init) => (init?.method === "HEAD" ? "hang" : deadSite(url, init)));
    const p = archiveFor("https://slow.example/p");
    await vi.advanceTimersByTimeAsync(2500);
    expect(await p).toBeNull();
    vi.useRealTimers();
    expect(getStore().getWayback("https://slow.example/p", 100)).toBeNull();
  });

  it("enriches in parallel, capped at 8 concurrent requests", async () => {
    let inFlight = 0;
    let max = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        inFlight++;
        max = Math.max(max, inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight--;
        const url = String(input);
        if (url.endsWith("/robots.txt")) return new Response("", { status: 404 });
        if (url.includes("wayback/available")) return new Response(JSON.stringify(SNAPSHOT));
        return new Response("", { status: init?.method === "HEAD" ? 404 : 200 });
      }),
    );
    const results = Array.from({ length: 20 }, (_, i) => mk({ url: `https://dead${i}.example/p` }));
    const found: string[] = [];
    await enrichWithArchives(results, (r) => found.push(r.id));
    expect(found).toHaveLength(20);
    expect(max).toBeLessThanOrEqual(8);
    expect(max).toBeGreaterThan(1);
  });

  it("applyCachedArchives overlays known archives without any network", () => {
    getStore().setWayback("https://dead.example/a", "https://web.archive.org/web/1/x", true);
    const out = applyCachedArchives([mk({ url: "https://dead.example/a" }), mk({ url: "https://ok.example/b" })]);
    expect(out[0]?.archivedUrl).toBe("https://web.archive.org/web/1/x");
    expect(out[1]?.archivedUrl).toBeUndefined();
  });
});

describe("robots.txt parser", () => {
  const rules = parseRobots(`User-agent: *\nDisallow: /a\nAllow: /a/ok\nDisallow: /*.pdf$\n\nUser-agent: LensMetaSearch\nDisallow: /lens-only`);
  it("prefers the group naming our product", () => {
    expect(isAllowedByRules(rules, "/lens-only/x")).toBe(false);
    expect(isAllowedByRules(rules, "/a/b")).toBe(true); // star group not applied
  });
  it("applies longest-match, wildcards and $ in the star group", () => {
    const star = parseRobots("User-agent: *\nDisallow: /a\nAllow: /a/ok\nDisallow: /*.pdf$");
    expect(isAllowedByRules(star, "/a/b")).toBe(false);
    expect(isAllowedByRules(star, "/a/ok/page")).toBe(true);
    expect(isAllowedByRules(star, "/doc.pdf")).toBe(false);
    expect(isAllowedByRules(star, "/doc.pdf?x=1")).toBe(true);
    expect(isAllowedByRules(star, "/free")).toBe(true);
  });
});
