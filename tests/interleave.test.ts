import { describe, expect, it } from "vitest";
import { dedupe } from "@/server/pipeline/dedupe";
import { interleave } from "@/server/pipeline/rank";
import { isPersonalBlog } from "@/lib/blog";
import { normalizeRaw } from "@/server/pipeline/normalize";
import { mk } from "./fixtures";

const urls = (rs: { url: string }[]) => rs.map((r) => r.url.replace("https://", ""));

describe("interleave (no ranking)", () => {
  it("alternates sources round-robin, each keeping its own order", () => {
    const merged = dedupe([
      { source: "a", results: [mk({ url: "https://a1.com" }), mk({ url: "https://a2.com" }), mk({ url: "https://a3.com" })] },
      { source: "b", results: [mk({ url: "https://b1.com" }), mk({ url: "https://b2.com" })] },
    ]);
    expect(urls(interleave(merged, ["a", "b"]))).toEqual(["a1.com", "b1.com", "a2.com", "b2.com", "a3.com"]);
  });
  it("respects registry order for ties, not arrival order", () => {
    const merged = dedupe([
      { source: "b", results: [mk({ url: "https://b1.com" })] },
      { source: "a", results: [mk({ url: "https://a1.com" })] },
    ]);
    expect(urls(interleave(merged, ["a", "b"]))).toEqual(["a1.com", "b1.com"]);
  });
  it("places a URL found by several sources at its earliest slot, once", () => {
    const merged = dedupe([
      { source: "a", results: [mk({ url: "https://x.com" }), mk({ url: "https://shared.com" })] },
      { source: "b", results: [mk({ url: "https://shared.com" })] },
    ]);
    const out = interleave(merged, ["a", "b"]);
    expect(urls(out)).toEqual(["x.com", "shared.com"]);
    expect(out[1]?.sources).toEqual(["a", "b"]);
  });
  it("adds no score fields and handles empty/single sources", () => {
    expect(interleave([], [])).toEqual([]);
    const [r] = interleave(dedupe([{ source: "a", results: [mk({ url: "https://a.com" })] }]), ["a"]);
    expect(r).not.toHaveProperty("score");
    expect(r).not.toHaveProperty("scoreBreakdown");
  });
});

describe("blog detection", () => {
  it.each([
    "https://someone.substack.com/p/x",
    "https://medium.com/@a/post",
    "https://alice.github.io/notes",
    "https://blog.example.org/2024/post",
    "https://myname.hashnode.dev/x",
  ])("tags %s as a blog", (u) => expect(isPersonalBlog(u)).toBe(true));
  it.each([
    "https://en.wikipedia.org/wiki/Blog",
    "https://blog.google/technology/ai/",
    "https://www.ibm.com/blog/neural-networks",
    "https://www.nytimes.com/2020/post/x",
    "https://example.com/article/neural-networks",
    "https://www.pluralsight.com/resources/blog/ai/deep-learning",
    "https://example.org/blog/my-post",
    "not a url",
  ])("does not tag %s", (u) => expect(isPersonalBlog(u)).toBe(false));
  it("retypes article results as blog, but not other types", () => {
    const out = normalizeRaw("searxng", [
      { url: "https://alice.github.io/x", title: "A", type: "article" },
      { url: "https://example.com/news", title: "B", type: "article" },
      { url: "https://alice.github.io/y", title: "C", type: "paper" },
    ]);
    expect(out.map((r) => r.type)).toEqual(["blog", "article", "paper"]);
  });
  it("dedupe prefers blog over article for the same URL", () => {
    const [m] = dedupe([
      { source: "searxng", results: [mk({ url: "https://a.com/x", type: "article" })] },
      { source: "marginalia", results: [mk({ url: "https://a.com/x", type: "blog" })] },
    ]);
    expect(m?.result.type).toBe("blog");
  });

  it("slots blogs earlier than other types at the same source rank", () => {
    const merged = dedupe([
      { source: "a", results: [mk({ url: "https://a1.com" }), mk({ url: "https://a2.com" }), mk({ url: "https://a3.com" })] },
      { source: "b", results: [mk({ url: "https://b1.com", type: "blog" }), mk({ url: "https://b2.com", type: "blog" }), mk({ url: "https://b3.com", type: "blog" })] },
    ]);
    expect(urls(interleave(merged, ["a", "b"]))).toEqual(["b1.com", "a1.com", "b2.com", "b3.com", "a2.com", "a3.com"]);
  });
  it("tags newsletter and .blog hosts as personal blogs", () => {
    expect(isPersonalBlog("https://x.beehiiv.com/p/a")).toBe(true);
    expect(isPersonalBlog("https://alice.mataroa.blog/a")).toBe(true);
    expect(isPersonalBlog("https://www.nytimes.com/a")).toBe(false);
  });

  it("treats unknown personal domains as independent, big platforms not", async () => {
    const { isIndependentSite } = await import("@/lib/blog");
    expect(isIndependentSite("https://www.seangoedecke.com/good-system-design/")).toBe(true);
    expect(isIndependentSite("https://github.com/a/b")).toBe(false);
    expect(isIndependentSite("https://www.theverge.com/x")).toBe(false);
    expect(isIndependentSite("https://design-system.service.gov.uk/")).toBe(false);
  });
});
