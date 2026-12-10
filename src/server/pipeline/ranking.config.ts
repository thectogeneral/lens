/** Every ranking weight lives here. Tune freely. */
export const rankingConfig = {
  /** Reciprocal Rank Fusion constant: score = 1 / (k + rank). */
  rrfK: 60,
  /** Per-connector multiplier applied to its RRF contribution. */
  sourceWeights: {
    searxng: 1,
    wikipedia: 1,
    hackernews: 0.9,
    youtube: 1,
    stackexchange: 0.9,
    "internet-archive": 0.8,
    openalex: 0.9,
    "monid-reddit": 0.8,
    "monid-tiktok": 0.6,
  } as Record<string, number>,
  /** Max additive boost from recency (only for time-sensitive queries). */
  recencyMaxBoost: 0.006,
  recencyHalfLifeDays: 365,
  /** Max additive boost from engagement (log scaled). */
  engagementMaxBoost: 0.006,
  /** Engagement value at which the log scale saturates. */
  engagementSaturation: 5000,
  /** Diversity: at most `maxPerDomain` results per domain in the top `topN`. */
  diversity: { topN: 15, maxPerDomain: 3 },
  /** Words that make a query time-sensitive, enabling the recency boost. */
  timeSensitivePattern: /\b(latest|news|new|today|current|recent|update[sd]?|release[sd]?|20[12]\d|this (week|month|year))\b/i,
};

export type RankingConfig = typeof rankingConfig;
