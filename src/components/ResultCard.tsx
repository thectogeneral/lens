import type { Result } from "@/lib/types";
import { domainOf } from "@/lib/query";
import { formatCount, formatDate, label } from "@/lib/format";

const TYPE_LABEL: Record<Result["type"], string> = {
  article: "Article",
  video: "Video",
  discussion: "Discussion",
  paper: "Paper",
  archived: "Archived",
  reference: "Reference",
};

export function SourceChips({ sources }: { sources: string[] }) {
  return (
    <>
      {sources.map((s) => (
        <span
          key={s}
          className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
        >
          {label(s)}
        </span>
      ))}
    </>
  );
}

function Meta({ r }: { r: Result }) {
  const e = r.engagement;
  const bits: string[] = [];
  if (r.type === "video" && e?.views !== undefined) bits.push(`${formatCount(e.views)} views`);
  if (r.type === "discussion") {
    if (e?.score !== undefined) bits.push(`${formatCount(e.score)} points`);
    if (e?.comments !== undefined) bits.push(`${formatCount(e.comments)} comments`);
  }
  if (r.type === "paper" && e?.score !== undefined) bits.push(`${formatCount(e.score)} citations`);
  const date = formatDate(r.publishedAt);
  if (date) bits.push(date);
  if (r.author) bits.push(r.author);
  return bits.length ? <span>{bits.join(" · ")}</span> : null;
}

export function ResultCard({ r }: { r: Result }) {
  const isVideo = r.type === "video";
  return (
    <article className="flex gap-4 rounded-xl p-3 hover:bg-zinc-50 dark:hover:bg-zinc-900">
      {isVideo && r.thumbnail && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={r.thumbnail}
          alt=""
          loading="lazy"
          className="h-24 w-40 shrink-0 rounded-lg bg-zinc-200 object-cover dark:bg-zinc-800"
        />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="font-medium uppercase tracking-wide">{TYPE_LABEL[r.type]}</span>
          <span aria-hidden>·</span>
          <span className="truncate">{domainOf(r.canonicalUrl)}</span>
          {r.type === "archived" && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
              Archived copy
            </span>
          )}
        </div>
        <h3 className="mt-0.5 text-lg leading-snug font-medium">
          <a
            href={r.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-700 hover:underline focus-visible:underline dark:text-indigo-300"
          >
            {r.title}
          </a>
        </h3>
        {r.snippet && <p className="mt-1 line-clamp-3 text-sm text-zinc-700 dark:text-zinc-300">{r.snippet}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <Meta r={r} />
          <SourceChips sources={r.sources} />
          {r.archivedUrl && (
            <a
              href={r.archivedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-amber-400 px-2 py-0.5 font-medium text-amber-800 hover:bg-amber-50 dark:text-amber-200 dark:hover:bg-amber-900/30"
            >
              Open archived copy
            </a>
          )}
        </div>
        {r.scoreBreakdown && (
          <details className="mt-1 text-xs text-zinc-400">
            <summary className="cursor-pointer">score {r.score.toFixed(4)}</summary>
            <pre>{JSON.stringify(r.scoreBreakdown, null, 1)}</pre>
          </details>
        )}
      </div>
    </article>
  );
}

export function StartHere({ r }: { r: Result }) {
  return (
    <section
      aria-label="Start here"
      className="mb-6 flex gap-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-900 dark:bg-indigo-950/40"
    >
      {r.thumbnail && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={r.thumbnail} alt="" className="hidden h-24 w-24 shrink-0 rounded-lg object-cover sm:block" />
      )}
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-wide text-indigo-700 uppercase dark:text-indigo-300">Start here</p>
        <h2 className="mt-0.5 text-xl font-semibold">
          <a href={r.url} target="_blank" rel="noopener noreferrer" className="hover:underline focus-visible:underline">
            {r.title}
          </a>
        </h2>
        <p className="mt-1 line-clamp-3 text-sm text-zinc-700 dark:text-zinc-300">{r.snippet}</p>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Wikipedia</p>
      </div>
    </section>
  );
}
