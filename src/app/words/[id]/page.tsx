import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeftIcon } from "@/components/icons";
import { Topbar } from "@/components/topbar";
import { WordCard } from "@/components/word-card";
import { isOwnerSignedIn } from "@/lib/auth";
import { countDueWords, getWord } from "@/lib/words";

type Props = { params: Promise<{ id: string }> };

export default async function WordDetailPage({ params }: Props) {
  if (!(await isOwnerSignedIn())) redirect("/login");
  const { id } = await params;
  const [word, dueCount] = await Promise.all([getWord(id), countDueWords()]);
  if (!word) notFound();

  return (
    <main className="app-shell">
      <Topbar active="words" dueCount={dueCount} />
      <div className="word-detail-page">
        <Link className="back-link" href="/"><ArrowLeftIcon size={18} /> Back to words</Link>
        <section className="card word-detail word-slideshow-card">
          <WordCard word={word} />
        </section>
      </div>
    </main>
  );
}
