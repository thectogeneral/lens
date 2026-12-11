const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function formatCount(n: number | undefined): string | null {
  return n === undefined ? null : compact.format(n);
}

export function formatDate(iso: string | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en", { year: "numeric", month: "short" });
}

export const SOURCE_LABELS: Record<string, string> = {
  searxng: "Web",
  "searxng-blogs": "Web (blogs)",
  marginalia: "Marginalia",
  "searxng-newsletters": "Web (newsletters)",
  substack: "Substack",
  "hn-blogs": "Personal sites (via HN)",
  wordpress: "WordPress",
  devto: "DEV",
  wikipedia: "Wikipedia",
  hackernews: "HN",
  youtube: "YouTube",
  stackexchange: "Stack Exchange",
  "internet-archive": "Internet Archive",
  openalex: "OpenAlex",
  "monid-reddit": "Reddit",
  "monid-tiktok": "TikTok",
};

export const label = (id: string) => SOURCE_LABELS[id] ?? id;
