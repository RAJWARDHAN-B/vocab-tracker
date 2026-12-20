import { redirect } from "next/navigation";
import { DailyPracticePlayer } from "@/components/daily-practice-player";
import { isOwnerSignedIn } from "@/lib/auth";

export default async function DailyPracticePage() {
  if (!(await isOwnerSignedIn())) redirect("/login");
  return <DailyPracticePlayer />;
}
