import type { RawResult, ResultType } from "@/lib/types";

export interface SearchOpts {
  limit: number;
}

export interface Connector {
  id: string;
  types: ResultType[];
  enabled(): boolean;
  search(q: string, opts: SearchOpts, signal: AbortSignal): Promise<RawResult[]>;
}

/** Thrown by a connector (or its quota guard) when its budget is spent. */
export class QuotaError extends Error {
  constructor(message = "quota exhausted") {
    super(message);
    this.name = "QuotaError";
  }
}
