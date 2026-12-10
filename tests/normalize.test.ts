import { describe, expect, it } from "vitest";
import { canonicalizeUrl, normalizeRaw, truncate } from "@/server/pipeline/normalize";

describe("canonicalizeUrl", () => {
  it("strips utm_*, fragments, trailing slash and www", () => {
    expect(canonicalizeUrl("https://www.Example.com/a/b/?utm_source=x&utm_medium=y#section")).toBe(
      "https://example.com/a/b",
    );
  });
  it("keeps meaningful query params, sorted", () => {
    expect(canonicalizeUrl("https://example.com/watch?v=abc&t=10&utm_campaign=z")).toBe(
      "https://example.com/watch?t=10&v=abc",
    );
  });
  it("treats http and https as the same", () => {
    expect(canonicalizeUrl("http://example.com/x")).toBe(canonicalizeUrl("https://example.com/x/"));
  });
  it("normalizes the bare root", () => {
    expect(canonicalizeUrl("https://example.com/")).toBe("https://example.com");
  });
  it("leaves garbage alone instead of throwing", () => {
    expect(canonicalizeUrl("not a url")).toBe("not a url");
  });
});

describe("normalizeRaw", () => {
  it("drops unsafe schemes and empty titles, strips html, caps snippet at 300", () => {
    const out = normalizeRaw("x", [
      { url: "javascript:alert(1)", title: "bad", type: "article" },
      { url: "https://a.com", title: "  ", type: "article" },
      { url: "https://a.com/p", title: "<b>Hi</b>", snippet: "word ".repeat(200), type: "article", thumbnail: "data:x" },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]?.title).toBe("Hi");
    expect(out[0]?.snippet.length).toBeLessThanOrEqual(300);
    expect(out[0]?.thumbnail).toBeUndefined();
  });
  it("truncate leaves short strings alone", () => {
    expect(truncate("short", 10)).toBe("short");
  });
});
