"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ConnectorReport, Result, ResultType } from "@/lib/types";
import { label } from "@/lib/format";
import { SseParser } from "@/lib/sse";
import { ResultCard, StartHere } from "./ResultCard";

type TabId = "all" | "article" | "blog" | "video" | "discussion" | "paper" | "archived";
const TABS: { id: TabId; text: string }[] = [
  { id: "all", text: "All" },
  { id: "article", text: "Articles" },
  { id: "blog", text: "Blogs" },
  { id: "video", text: "Videos" },
  { id: "discussion", text: "Discussions" },
  { id: "paper", text: "Papers" },
  { id: "archived", text: "Archived" },
];

type Problem = { kind: "rate_limited" | "blocked" | "error"; message: string };

export function ResultsView({ query }: { query: string }) {
  const [results, setResults] = useState<Result[]>([]);
  const [connectors, setConnectors] = useState<ConnectorReport[]>([]);
  const [expected, setExpected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true); // true until the first snapshot arrives
  const [complete, setComplete] = useState(false); // all sources have settled
  const [problem, setProblem] = useState<Problem | null>(null);
  const [tab, setTab] = useState<TabId>("all");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const ctrl = new AbortController();
    const archived = new Map<string, string>(); // archive enrichments survive later re-ranks
    let gotResults = false;
    (async () => {
      try {
        const res = await fetch(`/api/search/stream?q=${encodeURIComponent(query)}`, { signal: ctrl.signal });
        if (!res.ok || !res.body) {
          const body = await res.json().catch(() => ({}));
          const kind = res.status === 429 ? "rate_limited" : res.status === 422 ? "blocked" : "error";
          setProblem({ kind, message: body.message ?? "Something went wrong." });
          setLoading(false);
          return;
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        const parser = new SseParser();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          for (const msg of parser.push(value)) {
            const data = JSON.parse(msg.data);
            if (msg.event === "start") {
              setExpected(data.connectors);
            } else if (msg.event === "results") {
              gotResults = true;
              setResults(data.results.map((r: Result) => (archived.has(r.id) ? { ...r, archivedUrl: archived.get(r.id) } : r)));
              setConnectors(data.connectors);
              setLoading(false);
              if (data.final) setComplete(true);
            } else if (msg.event === "archive") {
              archived.set(data.id, data.archivedUrl);
              setResults((prev) => prev.map((r) => (r.id === data.id ? { ...r, archivedUrl: data.archivedUrl } : r)));
            } else if (msg.event === "fail") {
              throw new Error(data.message);
            }
          }
        }
        setLoading(false);
        setComplete(true);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setLoading(false);
        if (!gotResults) setProblem({ kind: "error", message: "Couldn't reach the server. Please try again." });
        else setComplete(true);
      }
    })();
    return () => ctrl.abort();
  }, [query]);

  const startHere = useMemo(() => results.find((r) => r.type === "reference"), [results]);
  const list = useMemo(() => results.filter((r) => r !== startHere), [results, startHere]);
  const counts = useMemo(() => {
    const c: Record<TabId, number> = { all: list.length, article: 0, blog: 0, video: 0, discussion: 0, paper: 0, archived: 0 };
    for (const r of list) if (r.type !== "reference") c[r.type as ResultType & TabId] += 1;
    return c;
  }, [list]);
  const visible = tab === "all" ? list : list.filter((r) => r.type === tab);

  function onTabKey(e: React.KeyboardEvent, i: number) {
    const n = TABS.length;
    const next = e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n : null;
    if (next === null) return;
    e.preventDefault();
    setTab(TABS[next]!.id);
    tabRefs.current[next]?.focus();
  }

  if (problem) return <ProblemState problem={problem} />;

  const responded = connectors.filter((c) => c.status === "ok").length;
  const attempted = connectors.filter((c) => c.status !== "skipped").length;
  const failed = connectors.filter((c) => c.status === "error" || c.status === "timeout");
  const waiting = expected.filter((id) => !connectors.some((c) => c.id === id));

  return (
    <div>
      <div role="tablist" aria-label="Result types" className="mb-4 flex gap-1 overflow-x-auto border-b border-zinc-200 dark:border-zinc-800">
        {TABS.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="results-panel"
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => onTabKey(e, i)}
            className={`-mb-px shrink-0 border-b-2 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-indigo-500 ${
              tab === t.id
                ? "border-indigo-600 font-semibold text-indigo-700 dark:border-indigo-400 dark:text-indigo-300"
                : "border-transparent text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            {t.text}
            {(complete || counts[t.id] > 0) && <span className="ml-1.5 text-xs text-zinc-500">{counts[t.id]}</span>}
          </button>
        ))}
      </div>

      {!loading && !complete && waiting.length > 0 && (
        <p role="status" className="mb-3 flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
          <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-500" aria-hidden />
          Still waiting on {waiting.map(label).join(", ")}…
        </p>
      )}

      <div id="results-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} aria-busy={loading}>
        {loading || (!complete && visible.length === 0) ? (
          <Skeletons />
        ) : (
          <>
            {tab === "all" && startHere && <StartHere r={startHere} />}
            {visible.length === 0 ? (
              <EmptyState query={query} tab={tab} anyResults={results.length > 0} />
            ) : (
              <div className="space-y-1">
                {visible.map((r) => (
                  <ResultCard key={r.id} r={r} />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {complete && attempted > 0 && (
        <footer className="mt-8 border-t border-zinc-200 pt-4 text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          <p role="status">
            {responded} of {attempted} sources responded
            {failed.length > 0 && <> · {failed.map((f) => label(f.id)).join(", ")} didn&apos;t respond in time</>}
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Source status">
            {connectors
              .filter((c) => c.status !== "skipped")
              .map((c) => (
                <li
                  key={c.id}
                  className={`rounded-full px-2 py-0.5 text-xs ${
                    c.status === "ok"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"
                      : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                  }`}
                >
                  {label(c.id)} · {c.status === "ok" ? `${c.count}` : c.status === "quota" ? "quota reached" : c.status}
                </li>
              ))}
          </ul>
        </footer>
      )}
    </div>
  );
}

function Skeletons() {
  return (
    <div className="space-y-5" aria-label="Loading results">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="animate-pulse space-y-2 p-3">
          <div className="h-3 w-24 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-5 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-3 w-full rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-3 w-5/6 rounded bg-zinc-200 dark:bg-zinc-800" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ query, tab, anyResults }: { query: string; tab: TabId; anyResults: boolean }) {
  return (
    <div className="py-12 text-center text-zinc-600 dark:text-zinc-400">
      <p className="text-lg font-medium">
        {anyResults && tab !== "all" ? "Nothing of this type yet" : `No results for “${query}”`}
      </p>
      <p className="mt-1 text-sm">
        {anyResults && tab !== "all"
          ? "Try the All tab, or another type."
          : "Check the spelling, or try a broader or different topic."}
      </p>
    </div>
  );
}

function ProblemState({ problem }: { problem: Problem }) {
  const title =
    problem.kind === "rate_limited" ? "You're searching a little fast" : problem.kind === "blocked" ? "Search unavailable" : "Something went wrong";
  return (
    <div role="alert" className="mx-auto max-w-md py-16 text-center">
      <p className="text-lg font-semibold">{title}</p>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">{problem.message}</p>
    </div>
  );
}
