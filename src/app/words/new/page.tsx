import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftIcon } from "@/components/icons";
import { Topbar } from "@/components/topbar";
import { WordForm } from "@/components/word-form";
import { isOwnerSignedIn } from "@/lib/auth";
import { listDueWords } from "@/lib/words";

export default async function NewWordPage() {
  if (!(await isOwnerSignedIn())) redirect("/login");
  const dueWords = await listDueWords();
  return (
    <main className="app-shell">
      <Topbar active="add" dueCount={dueWords.length} />
      <div className="narrow-content">
        <Link className="back-link" href="/"><ArrowLeftIcon size={18} /> Back to words</Link>
        <div className="page-heading">
          <p className="eyebrow">Vocabulary notebook</p>
          <h1>Add a word</h1>
          <p className="muted">Add the details you&apos;ll use to study this word.</p>
        </div>
        <section className="card form-panel"><WordForm /></section>
      </div>
    </main>
  );
}
