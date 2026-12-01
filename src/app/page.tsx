import Link from "next/link";
import { redirect } from "next/navigation";
import { BoltIcon, CardsIcon, FlameIcon, PlusIcon, SearchIcon, TargetIcon } from "@/components/icons";
import { StudyTimer } from "@/components/study-timer";
import { Topbar } from "@/components/topbar";
import { isOwnerSignedIn } from "@/lib/auth";
import { tileColor } from "@/lib/colors";
import { getActivePracticeSession, getPracticeStats } from "@/lib/practice";
import { getReviewProgress } from "@/lib/reviews";
import { REVIEW_TIME_ZONE } from "@/lib/time";
import { WORD_TAGS, type WordTag } from "@/lib/validation";
import { listDueWords, listWords } from "@/lib/words";

type Props = { searchParams: Promise<{ q?: string; tag?: string }> };

function filterHref(q: string, tag?: string) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (tag) params.set("tag", tag);
  const query = params.toString();
  return query ? `/?${query}#collection` : "/#collection";
}

export default async function HomePage({ searchParams }: Props) {
  if (!(await isOwnerSignedIn())) redirect("/login");

  const { q = "", tag: rawTag = "" } = await searchParams;
  const activeTag = (WORD_TAGS as readonly string[]).includes(rawTag)
    ? (rawTag as WordTag)
    : undefined;
  const [words, dueWords, progress, practice, activePractice] = await Promise.all([
    listWords(q, activeTag),
    listDueWords(),
    getReviewProgress(),
    getPracticeStats(),
    getActivePracticeSession(),
  ]);
  const now = new Date();
  const today = now.toLocaleDateString("en-IN", {
    timeZone: REVIEW_TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const nowIso = now.toISOString();

  return (
    <main className="app-shell">
      <Topbar active="words" dueCount={dueWords.length} />

      <section className="hero">
        <p className="eyebrow">{today}</p>
        <h1>Let&apos;s grow your words.</h1>
        <p className="muted">Review what&apos;s due, play a quick practice round, and keep your streak alive.</p>
      </section>

      <div className="dashboard-grid">
        <StudyTimer />
        <div className="stat-stack">
          <div className="stat-chip stat-flame">
            <span className="stat-icon"><FlameIcon size={24} /></span>
            <div>
              <strong>{progress.streak}</strong>
              <span>day{progress.streak === 1 ? "" : "s"} streak</span>
            </div>
          </div>
          <div className="stat-chip stat-cards">
            <span className="stat-icon"><CardsIcon size={24} /></span>
            <div>
              <strong>{progress.reviewedToday}</strong>
              <span>reviewed today</span>
            </div>
          </div>
          <div className="stat-chip stat-target">
            <span className="stat-icon"><TargetIcon size={24} /></span>
            <div>
              <strong>{practice.accuracy === null ? "—" : `${practice.accuracy}%`}</strong>
              <span>practice accuracy · {practice.answered} answered</span>
            </div>
          </div>
        </div>
      </div>

      <div className="action-grid">
        <Link className="action-tile action-review" href="/review">
          <span className="action-icon"><CardsIcon size={30} /></span>
          <span className="action-text">
            <strong>Review</strong>
            <span>{dueWords.length ? `${dueWords.length} word${dueWords.length === 1 ? "" : "s"} due now` : "Nothing due — nice!"}</span>
          </span>
        </Link>
        <Link className="action-tile action-practice" href={activePractice ? `/practice/${activePractice.id}` : "/practice"}>
          <span className="action-icon"><BoltIcon size={30} /></span>
          <span className="action-text">
            <strong>{activePractice ? "Resume practice" : "Practice"}</strong>
            <span>
              {activePractice
                ? `${activePractice.answeredCount} of ${activePractice.plannedCount} answered`
                : `${practice.completedSessions} round${practice.completedSessions === 1 ? "" : "s"} completed`}
            </span>
          </span>
        </Link>
        <Link className="action-tile action-gre" href="/gre">
          <span className="action-icon"><TargetIcon size={30} /></span>
          <span className="action-text">
            <strong>GRE Practice</strong>
            <span>Sentence Equivalence &amp; Text Completion</span>
          </span>
        </Link>
      </div>

      <section className="words-section" id="collection">
        <div className="section-heading">
          <div className="collection-heading">
            <h2>Your collection <span className="count-badge">{words.length}</span></h2>
            <Link className="button button-secondary slideshow-link" href="/words/slideshow">
              <CardsIcon size={18} /> Slideshow
            </Link>
          </div>
          <form action="/#collection" className="search-form" role="search">
            <SearchIcon size={18} className="search-icon" />
            <input aria-label="Search words" name="q" placeholder="Search words" defaultValue={q} />
            {activeTag && <input type="hidden" name="tag" value={activeTag} />}
          </form>
        </div>
        <nav aria-label="Filter by type" className="chip-row">
          <Link aria-current={!activeTag ? "true" : undefined} className={`chip${!activeTag ? " is-active" : ""}`} href={filterHref(q)}>
            All
          </Link>
          {WORD_TAGS.map((option) => (
            <Link
              aria-current={activeTag === option ? "true" : undefined}
              className={`chip chip-${tileColor(option, option)}${activeTag === option ? " is-active" : ""}`}
              href={filterHref(q, option)}
              key={option}
            >
              {option}
            </Link>
          ))}
        </nav>
        {words.length ? (
          <div className="word-grid">
            {words.map((word) => (
              <Link className={`word-tile tile-${tileColor(word.tag, word.word)}`} href={`/words/${word.id}`} key={word.id}>
                {word.imageUrl && (
                  <img alt="" className="word-tile-image" loading="lazy" src={word.imageUrl} />
                )}
                <div className="word-tile-body">
                  {word.tag && <span className="word-tag">{word.tag}</span>}
                  <h3>{word.word}</h3>
                  <p>{word.meaning}</p>
                </div>
                <span className="word-meta">
                  {word.nextReviewAt <= nowIso
                    ? "● Due now"
                    : `Next ${new Date(word.nextReviewAt).toLocaleDateString("en-IN", { timeZone: REVIEW_TIME_ZONE, day: "numeric", month: "short" })}`}
                </span>
              </Link>
            ))}
            <Link className="word-tile word-tile-add" href="/words/new">
              <span className="action-icon"><PlusIcon size={30} /></span>
              <strong>Add a word</strong>
            </Link>
          </div>
        ) : (
          <div className="card empty-state">
            <span className="empty-icon">🌱</span>
            <h2>{q || activeTag ? "No words match that filter." : "No words yet."}</h2>
            <p className="muted">{q || activeTag ? "Try a different search or type." : "Add your first word to start your collection."}</p>
            {q || activeTag ? (
              <Link className="button button-secondary" href="/#collection">Clear filters</Link>
            ) : (
              <Link className="button button-primary" href="/words/new">Add your first word</Link>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
