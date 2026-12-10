import type { Connector } from "./types";
import { searxng } from "./searxng";
import { wikipedia } from "./wikipedia";
import { hackernews } from "./hackernews";
import { youtube } from "./youtube";
import { stackexchange } from "./stackexchange";
import { internetArchive } from "./internet-archive";
import { openalex } from "./openalex";
import { marginalia } from "./marginalia";
import { monidReddit, monidTiktok } from "./monid";

/** Registry. Add new connectors here, in priority order. */
export const connectors: Connector[] = [
  searxng,
  marginalia,
  wikipedia,
  hackernews,
  youtube,
  stackexchange,
  internetArchive,
  openalex,
  monidReddit,
  monidTiktok,
];

export function enabledConnectors(): Connector[] {
  return connectors.filter((c) => c.enabled());
}
