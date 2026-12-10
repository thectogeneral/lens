import { z } from "zod";
import { env } from "../env";
import { getJson } from "../services/http";
import { YOUTUBE_SEARCH_COST, consumeQuota } from "../services/quota";
import type { Connector } from "./types";

const searchSchema = z.object({
  items: z.array(
    z.object({
      id: z.object({ videoId: z.string().optional() }),
      snippet: z.object({
        title: z.string(),
        description: z.string().optional(),
        publishedAt: z.string().optional(),
        channelTitle: z.string().optional(),
        thumbnails: z
          .object({
            medium: z.object({ url: z.string() }).optional(),
            high: z.object({ url: z.string() }).optional(),
            default: z.object({ url: z.string() }).optional(),
          })
          .optional(),
      }),
    }),
  ),
});

const statsSchema = z.object({
  items: z.array(z.object({ id: z.string(), statistics: z.object({ viewCount: z.string().optional() }).optional() })),
});

const VIDEOS_LIST_COST = 1;

export const youtube: Connector = {
  id: "youtube",
  types: ["video"],
  enabled: () => Boolean(env.youtubeKey),
  async search(q, opts, signal) {
    // search.list = 100 units, videos.list = 1 unit (for view counts).
    consumeQuota("youtube", YOUTUBE_SEARCH_COST + VIDEOS_LIST_COST);
    const url = new URL("https://www.googleapis.com/youtube/v3/search");
    url.searchParams.set("part", "snippet");
    url.searchParams.set("type", "video");
    url.searchParams.set("q", q);
    url.searchParams.set("maxResults", String(Math.min(opts.limit, 15)));
    url.searchParams.set("safeSearch", "moderate");
    url.searchParams.set("relevanceLanguage", "en");
    url.searchParams.set("key", env.youtubeKey);
    const data = await getJson(url.toString(), searchSchema, signal);
    const videos = data.items.filter((i) => i.id.videoId);
    if (videos.length === 0) return [];

    const views = new Map<string, number>();
    try {
      const sUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
      sUrl.searchParams.set("part", "statistics");
      sUrl.searchParams.set("id", videos.map((v) => v.id.videoId).join(","));
      sUrl.searchParams.set("key", env.youtubeKey);
      const stats = await getJson(sUrl.toString(), statsSchema, signal);
      for (const s of stats.items) if (s.statistics?.viewCount) views.set(s.id, Number(s.statistics.viewCount));
    } catch {
      /* view counts are a nicety; results are still useful without them */
    }

    return videos.map((v) => {
      const id = v.id.videoId as string;
      const th = v.snippet.thumbnails;
      return {
        url: `https://www.youtube.com/watch?v=${id}`,
        title: v.snippet.title,
        snippet: v.snippet.description ?? "",
        type: "video" as const,
        publishedAt: v.snippet.publishedAt,
        thumbnail: th?.medium?.url ?? th?.high?.url ?? th?.default?.url,
        author: v.snippet.channelTitle,
        engagement: { views: views.get(id) },
      };
    });
  },
};
