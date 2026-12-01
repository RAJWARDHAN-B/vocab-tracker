import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeftIcon } from "@/components/icons";
import { Topbar } from "@/components/topbar";
import { isOwnerSignedIn } from "@/lib/auth";
import { getWord, listDueWords } from "@/lib/words";
import { REVIEW_TIME_ZONE } from "@/lib/time";

type Props = { params: Promise<{ id: string }> };

export default async function WordDetailPage({ params }: Props) {
  if (!(await isOwnerSignedIn())) redirect("/login");
  const { id } = await params;
  const [word, dueWords] = await Promise.all([getWord(id), listDueWords()]);
  if (!word) notFound();

  const nextReviewDate = new Date(word.nextReviewAt).toLocaleDateString("en-IN", {
    timeZone: REVIEW_TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <main className="app-shell">
      <Topbar active="words" dueCount={dueWords.length} />
      <div className="narrow-content">
        <Link className="back-link" href="/"><ArrowLeftIcon size={18} /> Back to words</Link>
        <section className="card word-detail">
          <div className="word-detail-heading">
            <div>
              {word.tag && <span className="word-tag">{word.tag}</span>}
              <h1>{word.word}</h1>
            </div>
            <Link className="button button-primary word-detail-edit" href={`/words/${word.id}/edit`}>
              Edit word
            </Link>
          </div>

          {word.imageUrl && (
            <figure className="word-detail-image">
              <img src={word.imageUrl} alt={word.imageCaption || `Image for ${word.word}`} />
              {word.imageCaption && <figcaption>{word.imageCaption}</figcaption>}
            </figure>
          )}

          <div className="word-detail-section">
            <h2>Meaning</h2>
            <p>{word.meaning}</p>
          </div>

          <div className="word-detail-pair">
            <section className="word-detail-section">
              <h2>Synonyms</h2>
              {word.synonyms.length ? (
                <ul className="word-detail-list">{word.synonyms.map((item) => <li key={item}>{item}</li>)}</ul>
              ) : <p className="muted">None saved.</p>}
            </section>
            <section className="word-detail-section">
              <h2>Antonyms</h2>
              {word.antonyms.length ? (
                <ul className="word-detail-list">{word.antonyms.map((item) => <li key={item}>{item}</li>)}</ul>
              ) : <p className="muted">None saved.</p>}
            </section>
          </div>

          <div className="word-detail-section">
            <h2>Example</h2>
            <p>{word.example}</p>
          </div>
          <div className="word-detail-section">
            <h2>In a sentence</h2>
            <p>{word.inASentence}</p>
          </div>

          <div className="word-detail-meta">
            <span>Next review: {nextReviewDate}</span>
            <span>Review interval: {word.reviewIntervalDays} day{word.reviewIntervalDays === 1 ? "" : "s"}</span>
          </div>
        </section>
      </div>
    </main>
  );
}
