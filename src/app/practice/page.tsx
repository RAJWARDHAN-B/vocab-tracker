import Link from "next/link";
import { redirect } from "next/navigation";
import { BoltIcon } from "@/components/icons";
import { AbandonPracticeButton, PracticeSetup } from "@/components/practice-setup";
import { Topbar } from "@/components/topbar";
import { isOwnerSignedIn } from "@/lib/auth";
import { getActivePracticeSession } from "@/lib/practice";
import { listDueWords } from "@/lib/words";

export default async function PracticePage() {
  if (!(await isOwnerSignedIn())) redirect("/login");
  const [active, dueWords] = await Promise.all([getActivePracticeSession(), listDueWords()]);
  return (
    <main className="app-shell">
      <Topbar active="practice" dueCount={dueWords.length} />
      <div className="practice-setup">
        <div className="page-heading center">
          <span className="hero-badge"><BoltIcon size={34} /></span>
          <p className="eyebrow">Practice</p>
          <h1>Quick word games</h1>
          <p className="muted">
            Pick meanings, match words, spell with letter tiles and complete sentences.
            Practice doesn&apos;t change your review schedule, streak or daily timer.
          </p>
        </div>
        {active ? (
          <section className="card resume-card">
            <p className="eyebrow">Unfinished round</p>
            <h2>You have a practice round in progress</h2>
            <p className="muted">
              {active.answeredCount} of {active.plannedCount} questions answered
              {active.settings.tag ? ` · ${active.settings.tag}s only` : ""}.
            </p>
            <div className="progress-track">
              <span style={{ width: `${(active.answeredCount / active.plannedCount) * 100}%` }} />
            </div>
            <div className="button-row">
              <Link className="button button-primary" href={`/practice/${active.id}`}>Resume round</Link>
              <AbandonPracticeButton sessionId={active.id} />
            </div>
          </section>
        ) : (
          <PracticeSetup />
        )}
      </div>
    </main>
  );
}
