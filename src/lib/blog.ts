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
