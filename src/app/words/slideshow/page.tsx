import { redirect } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { WordSlideshow } from "@/components/word-slideshow";
import { isOwnerSignedIn } from "@/lib/auth";
import { countDueWords, listWords } from "@/lib/words";

export default async function WordSlideshowPage() {
  if (!(await isOwnerSignedIn())) redirect("/login");
  const [words, dueCount] = await Promise.all([listWords(), countDueWords()]);

  return (
    <main className="app-shell">
      <Topbar active="words" dueCount={dueCount} />
      <WordSlideshow words={words} />
    </main>
  );
}
