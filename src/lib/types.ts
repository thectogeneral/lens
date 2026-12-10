export type ResultType = "article" | "video" | "discussion" | "paper" | "archived" | "reference";

export const RESULT_TYPES: ResultType[] = ["article", "video", "discussion", "paper", "archived", "reference"];

export interface Engagement {
  score?: number;
  comments?: number;
  views?: number;
}

/** What a connector returns, before normalization. */
export interface RawResult {
  url: string;
  title: string;
  snippet?: string;
  type: ResultType;
  publishedAt?: string;
  thumbnail?: string;
  author?: string;
  engagement?: Engagement;
}

export interface Result {
  id: string;
  url: string;
  canonicalUrl: string;
  title: string;
  snippet: string;
  type: ResultType;
  source: string;
  sources: string[];
  publishedAt?: string;
  thumbnail?: string;
  author?: string;
  engagement?: Engagement;
  archivedUrl?: string;
  score: number;
  scoreBreakdown?: Record<string, number>;
}

export type ConnectorStatus = "ok" | "error" | "timeout" | "quota" | "skipped";

export interface ConnectorReport {
  id: string;
  status: ConnectorStatus;
  ms: number;
  count: number;
}

export interface SearchResponse {
  query: string;
  results: Result[];
  groups: Record<ResultType, number>;
  connectors: ConnectorReport[];
  cached: boolean;
}
