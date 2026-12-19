import { redirect } from "next/navigation";
import { ReviewDeck } from "@/components/review-deck";
import { Topbar } from "@/components/topbar";
import { isOwnerSignedIn } from "@/lib/auth";
import { getReviewProgress } from "@/lib/reviews";
import { countDueWords, listDueWords } from "@/lib/words";

export default async function ReviewPage() {
  if (!(await isOwnerSignedIn())) redirect("/login");
  const [dueWords, dueCount, progress] = await Promise.all([listDueWords(), countDueWords(), getReviewProgress()]);
  return (
    <main className="app-shell">
      <Topbar
        active="review"
        dueCount={dueCount}
        reviewedToday={progress.reviewedToday}
      />
      <div className="review-content">
        <div className="page-heading center">
          <p className="eyebrow">Daily review · {progress.reviewedToday} reviewed today</p>
          <h1>Review your words</h1>
          <p className="muted">Recall each word, then flip the card to check.</p>
        </div>
        <ReviewDeck words={dueWords} dueCount={dueCount} />
      </div>
    </main>
  );
}
