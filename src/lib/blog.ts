/** Hosts that are overwhelmingly personal or independent blogs. */
const BLOG_HOST_SUFFIXES = [
  "substack.com",
  "medium.com",
  "wordpress.com",
  "blogspot.com",
  "github.io",
  "dev.to",
  "hashnode.dev",
  "ghost.io",
  "bearblog.dev",
  "write.as",
  "notion.site",
  "tumblr.com",
  "livejournal.com",
  "beehiiv.com",
  "buttondown.com",
  "buttondown.email",
  "mataroa.blog",
  "micro.blog",
  "hey.com",
  "typepad.com",
  "weebly.com",
  "wixsite.com",
  "squarespace.com",
  "svbtle.com",
  "postach.io",
  "neocities.org",
  "bearblog.dev",
  "omg.lol",
  "ghost.org",
];

/** Large publishers that run a /blog/ section but are not personal blogs. */
const CORPORATE = /(^|\.)(google|microsoft|amazon|aws|apple|ibm|nvidia|meta|facebook|openai|anthropic|cloudflare|github|youtube|wikipedia|nytimes|bbc)\./;

/** Heuristic: is this URL a personal / independent blog post? */
export function isPersonalBlog(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (BLOG_HOST_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) return true;
  if (CORPORATE.test(`${host}.`)) return false;
  // The .blog TLD and newsletter./blog. subdomains are almost always writing sites.
  if (host.endsWith(".blog") && !CORPORATE.test(`${host}.`)) return true;
  if (host.startsWith("newsletter.")) return true;
  // `/blog/` paths are deliberately not used: company blogs (pluralsight.com/blog/...) would match.
  return host.startsWith("blog.");
}

/**
 * Big platforms, publishers, companies and code/docs hosts. Anything not on
 * this list (and not a known blog platform) is treated as a possibly
 * independent site when a source already implies it is a written post.
 */
const NOT_INDEPENDENT = /(^|\.)(google|microsoft|amazon|aws|apple|ibm|nvidia|meta|facebook|instagram|twitter|x|linkedin|openai|anthropic|cloudflare|github|gitlab|youtube|youtu|vimeo|wikipedia|wikimedia|reddit|stackoverflow|stackexchange|arxiv|acm|ieee|springer|nature|sciencedirect|nytimes|washingtonpost|wsj|bloomberg|reuters|bbc|cnn|theguardian|theverge|techcrunch|wired|arstechnica|forbes|businessinsider|economist|ft|apnews|npr|cnbc|zdnet|engadget|theregister|theatlantic|newyorker|vox|axios|politico|substack|medium|figma|adobe|atlassian|salesforce|hubspot|ycombinator|producthunt|mozilla|npmjs|pypi|docs|developer|developers|support|help)\./;

/** Is this URL on a site that is plausibly an individual's own domain/blog? */
export function isIndependentSite(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (isPersonalBlog(url)) return true;
  if (/\.(gov|edu|mil)(\.|$)/.test(host)) return false;
  return !NOT_INDEPENDENT.test(`${host}.`);
}
