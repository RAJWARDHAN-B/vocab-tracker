import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { TargetIcon } from "@/components/icons";
import { isOwnerSignedIn } from "@/lib/auth";
import { getGreStats, listGreQuestions } from "@/lib/gre";
import { greListSchema } from "@/lib/gre-api";
import { GRE_LABELS, GRE_TYPES } from "@/lib/gre-validation";

type Props = { searchParams: Promise<{ type?: string; offset?: string }> };

export default async function GrePage({ searchParams }: Props) {
  if (!(await isOwnerSignedIn())) redirect("/login");
  const search = await searchParams;
  const parsed = greListSchema.safeParse({ type: search.type ?? "se", offset: search.offset });
  if (!parsed.success) notFound();
  const { type = "se", offset, limit } = parsed.data;
  const [bank, stats] = await Promise.all([listGreQuestions(type, limit, offset), getGreStats()]);
  const next = bank.questions.find((q) => !q.solved);
  return (
    <main className="app-shell">
      <Topbar active="gre" />
      <section className="page-heading center">
        <span className="hero-badge"><TargetIcon size={34} /></span>
        <p className="eyebrow">GRE Practice</p>
        <h1>Read the clues. Find the fit.</h1>
        <p className="muted">Exam-format SE and TC drills from your agent-uploaded question bank. Untimed, with all-or-nothing scoring and explanations after submission.</p>
      </section>
      <div className="gre-mode-grid">
        {GRE_TYPES.map((mode) => {
          const stat = stats.find((s) => s.type === mode);
          return (
            <Link aria-current={mode === type ? "page" : undefined} className={`gre-mode tile-${mode === "se" ? "purple" : "teal"}${mode === type ? " is-active" : ""}`} href={`/gre?type=${mode}`} key={mode}>
              <span className="eyebrow">{mode.toUpperCase()}</span>
              <h2>{GRE_LABELS[mode]}</h2>
              <p>{mode === "se" ? "One blank. Six choices. Find the two that create equivalent meanings." : "One to three blanks. Choose one answer per blank to complete the passage."}</p>
              <strong>{stat?.total ?? 0} question{stat?.total === 1 ? "" : "s"} · {stat?.solved ?? 0} solved · {stat?.correct ?? 0} correct</strong>
            </Link>
          );
        })}
      </div>
      <section className="words-section">
        <div className="section-heading">
          <h2>{GRE_LABELS[type]} <span className="count-badge">{bank.total}</span></h2>
          {next && <Link className="button button-primary" href={`/gre/${next.id}`}>Play {type.toUpperCase()}</Link>}
        </div>
        <p className="muted gre-bank-note">Unanswered questions appear first. Your first submitted answer is saved; reopen solved questions to review the explanation.</p>
        {bank.total === 0 ? (
          <div className="card setup-card">
            <h3>Your {type.toUpperCase()} bank is ready to fill</h3>
            <p className="muted">Ask your AI agent to read <code>GET /api/agent</code>, then upload original questions to <code>POST /api/agent/gre/questions</code>. Each question includes its blanks, options, correct answers, and explanation.</p>
          </div>
        ) : (
          <div className="gre-question-list">
            {bank.questions.map((question) => (
              <Link className="card gre-question-link" href={`/gre/${question.id}`} key={question.id}>
                <span className={`gre-status${question.solved ? question.correct ? " is-correct" : " is-incorrect" : ""}`}>
                  {question.solved ? question.correct ? "Correct" : "Review answer" : "Unanswered"}
                </span>
                <p>{question.passage.replace(/\{\{([1-3])\}\}/g, " _____ ($1) ").slice(0, 220)}{question.passage.length > 220 ? "..." : ""}</p>
                <span className="muted">{question.solved ? "View answer & explanation" : "Solve question"} →</span>
              </Link>
            ))}
          </div>
        )}
        <nav className="button-row gre-pagination" aria-label="Question pages">
          {offset > 0 && <Link className="button button-secondary" href={`/gre?type=${type}&offset=${Math.max(0, offset - limit)}`}>Previous page</Link>}
          {offset + limit < bank.total && <Link className="button button-secondary" href={`/gre?type=${type}&offset=${offset + limit}`}>Next page</Link>}
        </nav>
      </section>
      <p className="muted gre-disclaimer">Independent practice, not an official ETS test or GRE score prediction. Practice does not affect vocabulary reviews or your daily timer.</p>
    </main>
  );
}
