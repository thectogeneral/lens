import { describe, expect, it } from "vitest";
import { dedupe } from "@/server/pipeline/dedupe";
import { mk } from "./fixtures";

describe("dedupe", () => {
  it("merges the same canonical URL across sources and lists all sources", () => {
    const merged = dedupe([
      { source: "searxng", results: [mk({ url: "https://a.com/x", snippet: "short" }), mk({ url: "https://b.com" })] },
      {
        source: "wikipedia",
        results: [mk({ url: "https://a.com/x", snippet: "a much longer snippet", thumbnail: "https://t/1.png" })],
      },
    ]);
    expect(merged).toHaveLength(2);
    const a = merged.find((m) => m.result.canonicalUrl === "https://a.com/x");
    expect(a?.result.sources).toEqual(["searxng", "wikipedia"]);
    expect(a?.ranks).toEqual({ searxng: 1, wikipedia: 1 });
    expect(a?.result.snippet).toBe("a much longer snippet");
    expect(a?.result.thumbnail).toBe("https://t/1.png");
  });
  it("keeps the max engagement of duplicates", () => {
    const [m] = dedupe([
      { source: "a", results: [mk({ url: "https://a.com", engagement: { score: 5 } })] },
      { source: "b", results: [mk({ url: "https://a.com", engagement: { score: 50, comments: 2 } })] },
    ]);
    expect(m?.result.engagement).toEqual({ score: 50, comments: 2, views: undefined });
  });
});
