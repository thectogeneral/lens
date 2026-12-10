import type { Result } from "@/lib/types";
import { hashId } from "@/server/pipeline/normalize";

export function mk(over: Partial<Result> & { url: string }): Result {
  const canonicalUrl = over.canonicalUrl ?? over.url;
  return {
    id: hashId(canonicalUrl),
    canonicalUrl,
    title: "t",
    snippet: "",
    type: "article",
    source: "searxng",
    sources: [over.source ?? "searxng"],
    score: 0,
    ...over,
  };
}
