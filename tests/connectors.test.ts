import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SqliteStore } from "@/server/db/sqlite";
import { setStore } from "@/server/db/sqlite";
import { hackernews } from "@/server/connectors/hackernews";
import { internetArchive } from "@/server/connectors/internet-archive";
import { abstractFromIndex, openalex } from "@/server/connectors/openalex";
import { searxng } from "@/server/connectors/searxng";
import { stackexchange } from "@/server/connectors/stackexchange";
import { marginalia } from "@/server/connectors/marginalia";
import { substack } from "@/server/connectors/substack";
import { devto } from "@/server/connectors/devto";
import { hnBlogs } from "@/server/connectors/hn-blogs";
import { wordpress } from "@/server/connectors/wordpress";
import { searxngBlogs } from "@/server/connectors/searxng";
import { wikipedia } from "@/server/connectors/wikipedia";
import { youtube } from "@/server/connectors/youtube";
import { extractItems, monidReddit, monidTiktok } from "@/server/connectors/monid";
import { QuotaError } from "@/server/connectors/types";
import { consumeQuota, quotaState } from "@/server/services/quota";

const sig = () => new AbortController().signal;
const opts = { limit: 10 };

function mockFetch(handler: (url: string, init?: RequestInit) => unknown, status = 200) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = handler(String(input), init);
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

beforeEach(() => setStore(new SqliteStore(":memory:")));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  setStore(undefined);
});

describe("searxng", () => {
  it("is disabled without SEARXNG_URL and maps results", async () => {
    vi.stubEnv("SEARXNG_URL", "");
    expect(searxng.enabled()).toBe(false);
    vi.stubEnv("SEARXNG_URL", "http://sx.local");
    expect(searxng.enabled()).toBe(true);
    const f = mockFetch(() => ({ results: [{ url: "https://a.com/x", title: "A", content: "c", publishedDate: null }] }));
    const out = await searxng.search("q", opts, sig());
    expect(out).toEqual([expect.objectContaining({ url: "https://a.com/x", title: "A", type: "article" })]);
    expect(String(f.mock.calls[0]?.[0])).toContain("format=json");
  });
  it("treats zero results with unresponsive engines as an error", async () => {
    vi.stubEnv("SEARXNG_URL", "http://sx.local");
    mockFetch(() => ({ results: [], unresponsive_engines: [["duckduckgo", "CAPTCHA"]] }));
    await expect(searxng.search("q", opts, sig())).rejects.toThrow(/engines unavailable/);
  });
  it("rejects malformed responses (Zod)", async () => {
    vi.stubEnv("SEARXNG_URL", "http://sx.local");
    mockFetch(() => ({ nope: true }));
    await expect(searxng.search("q", opts, sig())).rejects.toThrow();
  });
});

describe("marginalia", () => {
  it("sends the API-Key header and maps small-web results as blogs", async () => {
    vi.stubEnv("MARGINALIA_API_KEY", "mykey");
    const f = mockFetch(() => ({ query: "q", license: "CC", results: [{ url: "https://alice.example/post", title: "My post", description: "d" }] }));
    const [r] = await marginalia.search("q", opts, sig());
    expect(r).toMatchObject({ url: "https://alice.example/post", type: "blog", snippet: "d" });
    expect((f.mock.calls[0]?.[1]?.headers as Record<string, string>)["API-Key"]).toBe("mykey");
    expect(String(f.mock.calls[0]?.[0])).toContain("api2.marginalia-search.com");
  });
  it("falls back to the shared public key and fails (not crashes) when rate limited", async () => {
    vi.stubEnv("MARGINALIA_API_KEY", "");
    const f = mockFetch(() => ({}), 429);
    await expect(marginalia.search("q", opts, sig())).rejects.toThrow();
    expect((f.mock.calls[0]?.[1]?.headers as Record<string, string>)["API-Key"]).toBe("public");
  });
});

describe("wikipedia", () => {
  it("orders by search index and builds page URLs", async () => {
    mockFetch(() => ({
      query: {
        pages: {
          "2": { title: "Second page", index: 2, extract: "two" },
          "1": { title: "Solar panel", index: 1, extract: "one", thumbnail: { source: "https://img/1.jpg" } },
        },
      },
    }));
    const out = await wikipedia.search("solar", opts, sig());
    expect(out.map((r) => r.title)).toEqual(["Solar panel", "Second page"]);
    expect(out[0]?.url).toBe("https://en.wikipedia.org/wiki/Solar_panel");
    expect(out[0]?.type).toBe("reference");
  });
  it("returns [] when there are no hits", async () => {
    mockFetch(() => ({ batchcomplete: "" }));
    expect(await wikipedia.search("zzzz", opts, sig())).toEqual([]);
  });
});

describe("hackernews", () => {
  it("links to the thread and carries engagement", async () => {
    mockFetch(() => ({
      hits: [{ objectID: "42", title: "Hello", url: "https://x.com/post", points: 10, num_comments: 3, created_at: "2025-01-01T00:00:00Z" }],
    }));
    const [r] = await hackernews.search("q", opts, sig());
    expect(r?.url).toBe("https://news.ycombinator.com/item?id=42");
    expect(r?.engagement).toEqual({ score: 10, comments: 3 });
    expect(r?.snippet).toContain("x.com");
  });
});

describe("youtube", () => {
  it("is disabled without a key", () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    expect(youtube.enabled()).toBe(false);
  });
  it("maps videos, adds view counts and spends 101 quota units", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "k");
    mockFetch((url) =>
      url.includes("/search")
        ? { items: [{ id: { videoId: "abc" }, snippet: { title: "Vid", channelTitle: "Chan", thumbnails: { medium: { url: "https://i/t.jpg" } } } }] }
        : { items: [{ id: "abc", statistics: { viewCount: "12345" } }] },
    );
    const [r] = await youtube.search("q", opts, sig());
    expect(r).toMatchObject({ url: "https://www.youtube.com/watch?v=abc", type: "video", thumbnail: "https://i/t.jpg", engagement: { views: 12345 } });
    expect(quotaState("youtube")?.day?.used).toBe(101);
  });
  it("throws QuotaError and makes no request once the daily budget is spent", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "k");
    const f = mockFetch(() => ({ items: [] }));
    for (let i = 0; i < 99; i++) consumeQuota("youtube", 101); // 9,999 of 10,000
    await expect(youtube.search("q", opts, sig())).rejects.toBeInstanceOf(QuotaError);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("stackexchange", () => {
  it("decodes titles and maps engagement", async () => {
    mockFetch(() => ({
      items: [{ title: "What&#39;s a monad?", link: "https://stackoverflow.com/q/1", score: 7, answer_count: 2, view_count: 900, tags: ["haskell"], creation_date: 1700000000 }],
    }));
    const [r] = await stackexchange.search("monad", opts, sig());
    expect(r).toMatchObject({ url: "https://stackoverflow.com/q/1", type: "discussion", engagement: { score: 7, comments: 2, views: 900 } });
    expect(r?.publishedAt).toMatch(/^2023-/);
  });
});

describe("internet-archive", () => {
  it("handles string-or-array fields and builds details/thumbnail URLs", async () => {
    mockFetch(() => ({
      response: { docs: [{ identifier: "book1", title: ["Old Book"], description: ["a", "b"], creator: "Someone", downloads: 55, date: "1901-01-01T00:00:00Z" }, { identifier: "notitle" }] },
    }));
    const out = await internetArchive.search("old", opts, sig());
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ url: "https://archive.org/details/book1", title: "Old Book", snippet: "a b", type: "archived", engagement: { views: 55 } });
  });
});

describe("openalex", () => {
  it("rebuilds abstracts and uses citations as score", async () => {
    mockFetch((url) => {
      expect(url).toContain("mailto=me%40example.com");
      return {
        results: [{ id: "https://openalex.org/W1", doi: "https://doi.org/10.1/x", title: "Paper", cited_by_count: 9, primary_location: { landing_page_url: null }, authorships: [{ author: { display_name: "A" } }, { author: { display_name: "B" } }, { author: { display_name: "C" } }], abstract_inverted_index: { Hello: [0], world: [1] } }],
      };
    });
    vi.stubEnv("CONTACT_EMAIL", "me@example.com");
    const [r] = await openalex.search("q", opts, sig());
    expect(r).toMatchObject({ url: "https://doi.org/10.1/x", snippet: "Hello world", author: "A, B et al.", engagement: { score: 9 } });
    expect(abstractFromIndex(null)).toBe("");
  });
});

describe("monid", () => {
  it("is disabled without a key", () => {
    vi.stubEnv("MONID_API_KEY", "");
    expect(monidReddit.enabled()).toBe(false);
    expect(monidTiktok.enabled()).toBe(false);
  });
  it("calls /v1/run with a free-only cost cap and maps Reddit posts", async () => {
    vi.stubEnv("MONID_API_KEY", "monid_live_x");
    const f = mockFetch(() => ({
      status: "COMPLETED",
      output: { posts: [{ id: "1", url: "https://reddit.com/r/x/1", title: "Post", text: null, subreddit: "x", author: "u", likes: 5, comments: 2, postedAt: "2025-05-01T00:00:00Z" }] },
    }));
    const [r] = await monidReddit.search("q", opts, sig());
    expect(r).toMatchObject({ url: "https://reddit.com/r/x/1", type: "discussion", engagement: { score: 5, comments: 2 }, snippet: "Posted in r/x" });
    const init = f.mock.calls[0]?.[1];
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer monid_live_x");
    expect(JSON.parse(String(init?.body))).toMatchObject({ provider: "sft", endpoint: "/free/reddit/search", maxCost: 0 });
  });
  it("maps TikTok videos", async () => {
    vi.stubEnv("MONID_API_KEY", "k");
    mockFetch(() => ({ status: "COMPLETED", output: [{ url: "https://tiktok.com/@a/video/1", text: "cool caption", views: 1000, likes: 10, thumbnailUrl: "https://t/1.jpg" }] }));
    const [r] = await monidTiktok.search("q", opts, sig());
    expect(r).toMatchObject({ type: "video", title: "cool caption", engagement: { views: 1000, score: 10 } });
  });
  it("treats 404 as no results, other HTTP errors as failures", async () => {
    vi.stubEnv("MONID_API_KEY", "k");
    mockFetch(() => ({}), 404);
    expect(await monidReddit.search("q", opts, sig())).toEqual([]);
    mockFetch(() => ({}), 500);
    await expect(monidReddit.search("q", opts, sig())).rejects.toThrow();
  });
  it("shares one pool across Reddit and TikTok and stops at the hourly limit", async () => {
    vi.stubEnv("MONID_API_KEY", "k");
    const f = mockFetch(() => ({ status: "COMPLETED", output: [] }));
    for (let i = 0; i < 25; i++) await monidReddit.search("q", opts, sig());
    for (let i = 0; i < 25; i++) await monidTiktok.search("q", opts, sig());
    await expect(monidReddit.search("q", opts, sig())).rejects.toBeInstanceOf(QuotaError);
    await expect(monidTiktok.search("q", opts, sig())).rejects.toBeInstanceOf(QuotaError);
    expect(f).toHaveBeenCalledTimes(50);
    expect(quotaState("monid-reddit")?.hour).toEqual({ used: 50, limit: 50 });
  });
  it("extractItems tolerates odd shapes", () => {
    expect(extractItems(null)).toEqual([]);
    expect(extractItems({ a: 1 })).toEqual([]);
    expect(extractItems([{ url: "x" }, "junk"])).toHaveLength(1);
  });
});

describe("substack", () => {
  it("maps newsletter posts as blogs", async () => {
    const f = mockFetch(() => ({
      results: [
        { title: "T", canonical_url: "https://a.substack.com/p/t", subtitle: "sub", post_date: "2026-01-01T00:00:00Z", reaction_count: 5 },
        { title: null, canonical_url: null },
      ],
    }));
    const out = await substack.search("q", opts, sig());
    expect(out).toEqual([expect.objectContaining({ url: "https://a.substack.com/p/t", type: "blog", snippet: "sub", engagement: expect.objectContaining({ score: 5 }) })]);
    expect(String(f.mock.calls[0]?.[0])).toContain("substack.com/api/v1/post/search");
  });
});

describe("devto", () => {
  it("maps articles as blogs", async () => {
    mockFetch(() => [{ title: "P", url: "https://dev.to/a/p", description: "d", public_reactions_count: 3 }]);
    const [r] = await devto.search("q", opts, sig());
    expect(r).toMatchObject({ url: "https://dev.to/a/p", type: "blog", snippet: "d" });
  });
});

describe("searxng-blogs", () => {
  it("adds personal-web terms to the query", async () => {
    vi.stubEnv("SEARXNG_URL", "http://sx.local");
    const f = mockFetch(() => ({ results: [] }));
    await searxngBlogs.search("rust", opts, sig());
    expect(new URL(String(f.mock.calls[0]?.[0])).searchParams.get("q")).toContain('rust ("my thoughts" OR newsletter');
  });
});

describe("hn-blogs", () => {
  it("links to the article and keeps only independent sites", async () => {
    mockFetch(() => ({
      hits: [
        { title: "Mine", url: "https://alice.dev/posts/x", points: 120 },
        { title: "Corp", url: "https://www.nytimes.com/x" },
        { title: "Ask HN", url: null },
      ],
    }));
    const out = await hnBlogs.search("q", opts, sig());
    expect(out.map((r) => r.url)).toEqual(["https://alice.dev/posts/x"]);
    expect(out[0]).toMatchObject({ type: "blog", snippet: "Shared on Hacker News (120 points)" });
  });
});

describe("wordpress", () => {
  it("maps reader posts as blogs and strips HTML", async () => {
    const f = mockFetch(() => ({ posts: [{ URL: "https://bob.blog/a", title: "Hi &amp; bye", excerpt: "<p>x</p>", site_name: "Bob" }] }));
    const [r] = await wordpress.search("q", opts, sig());
    expect(r).toMatchObject({ url: "https://bob.blog/a", title: "Hi & bye", snippet: "x", type: "blog", author: "Bob" });
    expect(String(f.mock.calls[0]?.[0])).toContain("public-api.wordpress.com/rest/v1.1/read/search");
  });
});
