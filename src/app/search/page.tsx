import Link from "next/link";
import { redirect } from "next/navigation";
import { ResultsView } from "@/components/ResultsView";
import { SearchBox } from "@/components/SearchBox";
import { ThemeToggle } from "@/components/ThemeToggle";
import { normalizeQuery } from "@/lib/query";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = normalizeQuery((await searchParams).q);
  return { title: q ? `${q} · Lens` : "Lens" };
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = normalizeQuery((await searchParams).q);
  if (!q) redirect("/");
  return (
    <div className="mx-auto w-full max-w-3xl px-4">
      <header className="flex items-center gap-4 py-4">
        <Link href="/" className="text-2xl font-semibold tracking-tight">
          Lens
        </Link>
        <div className="flex-1">
          <SearchBox key={q} initial={q} />
        </div>
        <ThemeToggle />
      </header>
      <main id="main" className="pb-16">
        <ResultsView key={q} query={q} />
      </main>
    </div>
  );
}
