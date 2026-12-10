import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SseParser, encodeSse } from "@/lib/sse";
import type { Connector } from "@/server/connectors/types";
import { SqliteStore, setStore } from "@/server/db/sqlite";
import { streamSearch, type StreamEvent } from "@/server/pipeline/stream";
import { runSearch } from "@/server/pipeline/search";
import { clearRobotsCache } from "@/server/services/robots";

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fake(id: string, ms: number, urls: string[], type: Connector["types"][number] = "article"): Connector {
  return {
    id,
    types: [type],
    enabled: () => true,
    search: async () => {
      await delay(ms);
      return urls.map((u) => ({ url: u, title: `T ${u}`, type }));
    },
  };
}

async function collect(gen: AsyncGenerator<StreamEvent>) {
  const out: StreamEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

beforeEach(() => {
  setStore(new SqliteStore(":memory:"));
  clearRobotsCache();
});
afterEach(() => {
  vi.unstubAllGlobals();
  setStore(undefined);
});

describe("SSE codec", () => {
  it("round-trips events split across arbitrary chunk boundaries", () => {
    const wire = encodeSse("results", { a: 1 }) + encodeSse("done", { n: "x\ny" });
    const p = new SseParser();
    const msgs = [];
    for (let i = 0; i < wire.length; i += 7) msgs.push(...p.push(wire.slice(i, i + 7)));
    expect(msgs.map((m) => m.event)).toEqual(["results", "done"]);
    expect(JSON.parse(msgs[1]!.data)).toEqual({ n: "x\ny" });
  });
});

describe("streamSearch", () => {
  it("emits the fastest source first, then merged re-ranks, then done", async () => {
    const events = await collect(
      streamSearch({
        query: "q",
        types: [],
        limit: 50,
        enrich: false,
        connectors: [fake("slow", 60, ["https://shared.com/p", "https://b.com"]), fake("fast", 5, ["https://shared.com/p/"])],
      }),
    );
    expect(events.map((e) => e.event)).toEqual(["start", "results", "results", "done"]);
    const [, r1, r2] = events as [StreamEvent, Extract<StreamEvent, { event: "results" }>, Extract<StreamEvent, { event: "results" }>];
    expect(r1.data.final).toBe(false);
    expect(r1.data.connectors.map((c) => c.id)).toEqual(["fast"]);
    expect(r1.data.results).toHaveLength(1);
    expect(r2.data.final).toBe(true);
    expect(r2.data.results).toHaveLength(2); // shared.com deduped across sources
    expect(r2.data.results[0]?.sources.sort()).toEqual(["fast", "slow"]);
  });

  it("survives a failing connector and serves the second search from cache", async () => {
    const boom: Connector = { id: "boom", types: ["article"], enabled: () => true, search: async () => { throw new Error("x"); } };
    const conns = [fake("ok", 1, ["https://a.com"]), fake("ok2", 1, ["https://b.com"])];
    const first = await collect(streamSearch({ query: "cache me", types: [], limit: 50, enrich: false, connectors: conns }));
    const second = await collect(streamSearch({ query: "cache me", types: [], limit: 50, enrich: false, connectors: conns }));
    const last = second.find((e) => e.event === "results") as Extract<StreamEvent, { event: "results" }>;
    expect(last.data.cached).toBe(true);
    expect(first.at(-1)?.event).toBe("done");

    const withBoom = await collect(streamSearch({ query: "partial", types: [], limit: 50, enrich: false, connectors: [boom, ...conns] }));
    const fin = withBoom.filter((e) => e.event === "results").at(-1) as Extract<StreamEvent, { event: "results" }>;
    expect(fin.data.connectors.find((c) => c.id === "boom")?.status).toBe("error");
    expect(fin.data.results).toHaveLength(2);
    // partial answers are not cached
    const again = await collect(streamSearch({ query: "partial", types: [], limit: 50, enrich: false, connectors: [boom, ...conns] }));
    expect((again.find((e) => e.event === "results") as Extract<StreamEvent, { event: "results" }>).data.cached).toBe(false);
  });

  it("emits an archive event for a dead link after results (dead-link acceptance case)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/robots.txt")) return new Response("", { status: 404 });
        if (url.includes("wayback/available"))
          return new Response(JSON.stringify({ archived_snapshots: { closest: { available: true, url: "http://web.archive.org/web/2019/https://gone.example/old" } } }));
        return new Response("", { status: url.startsWith("https://gone.example") && init?.method === "HEAD" ? 404 : 200 });
      }),
    );
    const events = await collect(
      streamSearch({ query: "dead link", types: [], limit: 50, connectors: [fake("web", 1, ["https://gone.example/old", "https://fine.example/ok"])] }),
    );
    const names = events.map((e) => e.event);
    expect(names.indexOf("archive")).toBeGreaterThan(names.lastIndexOf("results"));
    expect(names.at(-1)).toBe("done");
    const arch = events.filter((e) => e.event === "archive") as Extract<StreamEvent, { event: "archive" }>[];
    expect(arch).toHaveLength(1);
    expect(arch[0]?.data.archivedUrl).toBe("https://web.archive.org/web/2019/https://gone.example/old");

    // a later non-streaming search shows the cached archive link without any network
    const res = await runSearch({ query: "dead link", types: [], limit: 50, connectors: [fake("web", 1, ["https://gone.example/old"])] });
    expect(res.cached).toBe(true);
    expect(res.results.find((r) => r.canonicalUrl === "https://gone.example/old")?.archivedUrl).toBe(
      "https://web.archive.org/web/2019/https://gone.example/old",
    );
    expect(res.results.find((r) => r.canonicalUrl === "https://fine.example/ok")?.archivedUrl).toBeUndefined();
  });
});
