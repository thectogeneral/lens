/** Central, lazily-read environment access so tests can override process.env. */
export const env = {
  get searxngUrl() {
    return process.env.SEARXNG_URL || "";
  },
  get youtubeKey() {
    return process.env.YOUTUBE_API_KEY || "";
  },
  get monidKey() {
    return process.env.MONID_API_KEY || "";
  },
  get stackKey() {
    return process.env.STACKEXCHANGE_KEY || "";
  },
  get contactEmail() {
    return process.env.CONTACT_EMAIL || "";
  },
  get timeoutMs() {
    const n = Number(process.env.CONNECTOR_TIMEOUT_MS);
    return Number.isFinite(n) && n > 0 ? n : 5000;
  },
  get cacheTtlSeconds() {
    const n = Number(process.env.CACHE_TTL_SECONDS);
    return Number.isFinite(n) && n > 0 ? n : 86400;
  },
  get databasePath() {
    return process.env.DATABASE_PATH || "./data/lens.db";
  },
  get isDev() {
    return process.env.NODE_ENV !== "production";
  },
};

export function userAgent(): string {
  const contact = env.contactEmail ? `; mailto:${env.contactEmail}` : "";
  return `LensMetaSearch/0.1 (+https://github.com/lens-search/lens${contact})`;
}
