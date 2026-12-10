import Link from "next/link";
import { SearchBox } from "@/components/SearchBox";
import { ThemeToggle } from "@/components/ThemeToggle";

const EXAMPLES = ["how transformers work", "solar panels", "Yoruba history", "CRISPR gene editing", "the Roman economy"];

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex justify-end gap-3 p-4">
        <Link href="/about" className="rounded-full px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
          How it works
        </Link>
        <ThemeToggle />
      </header>
      <main id="main" className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center px-4 pb-32">
        <h1 className="mb-2 text-5xl font-semibold tracking-tight">Lens</h1>
        <p className="mb-8 text-center text-zinc-600 dark:text-zinc-400">
          Search to understand. One ranked list of the best articles, videos, discussions, papers and archives on any topic.
        </p>
        <SearchBox large />
        <ul className="mt-6 flex flex-wrap justify-center gap-2" aria-label="Example topics">
          {EXAMPLES.map((e) => (
            <li key={e}>
              <Link
                href={`/search?q=${encodeURIComponent(e)}`}
                className="rounded-full border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                {e}
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
