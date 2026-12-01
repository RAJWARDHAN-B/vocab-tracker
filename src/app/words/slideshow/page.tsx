import { redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { WordSlideshow } from "@/components/word-slideshow";
import { isOwnerSignedIn } from "@/lib/auth";
import { listDueWords, listWords } from "@/lib/words";

export default async function WordSlideshowPage() {
  if (!(await isOwnerSignedIn())) redirect("/login");
  const [words, dueWords] = await Promise.all([listWords(), listDueWords()]);

  return (
    <main className="app-shell">
      <Topbar active="words" dueCount={dueWords.length} />
      <WordSlideshow words={words} />
    </main>
  );
}
