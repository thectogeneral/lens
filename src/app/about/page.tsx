import Link from "next/link";

export const metadata = { title: "How Lens works · Lens" };

export default function About() {
  return (
    <main id="main" className="prose-lens mx-auto max-w-2xl space-y-4 px-4 py-12">
      <Link href="/" className="text-sm text-indigo-700 hover:underline dark:text-indigo-300">
        ← Back to search
      </Link>
      <h1 className="text-3xl font-semibold">How Lens works and where results come from</h1>
      <p>
        Lens is a live meta-search engine. It does not crawl or store the internet. When you search, it asks several
        existing sources at the same time, merges their answers, removes duplicates and ranks what is left.
      </p>
      <h2 className="pt-2 text-xl font-semibold">Sources</h2>
      <ul className="list-disc space-y-1 pl-6">
        <li>Web articles: a self-hosted SearXNG instance.</li>
        <li>Personal blogs, newsletters and personal sites: Substack, WordPress.com, DEV, posts on personal domains shared on Hacker News, Marginalia Search (CC-BY-NC-SA 4.0), and web queries aimed at blogs and newsletter platforms. Blogs are placed earlier than other types.</li>
        <li>Reference: Wikipedia.</li>
        <li>Discussions: Hacker News, Stack Exchange, and Reddit when configured.</li>
        <li>Videos: YouTube, and TikTok when configured.</li>
        <li>Papers: OpenAlex.</li>
        <li>Archived material and books: the Internet Archive. Dead links get a Wayback Machine copy when one exists.</li>
      </ul>
      <h2 className="pt-2 text-xl font-semibold">Ordering</h2>
      <p>
        Lens does not rank results. It merges what each source returns and interleaves them, so sources take turns and
        each keeps its own order. Personal blogs are given roughly twice the room near the top. A page returned by several sources appears once, with all of its sources listed.
      </p>
      <h2 className="pt-2 text-xl font-semibold">What Lens shows and stores</h2>
      <p>
        Lens shows titles, short snippets, thumbnails and links, and always links to the original source. It does not
        copy full articles. Searches are logged as text with a count only; IP addresses are never stored with queries.
        Results are cached for up to 24 hours.
      </p>
    </main>
  );
}
