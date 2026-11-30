import { notFound, redirect } from "next/navigation";
import { PracticePlayer } from "@/components/practice-player";
import { isOwnerSignedIn } from "@/lib/auth";
import { getPracticeSessionView } from "@/lib/practice";
import { uuidSchema } from "@/lib/practice-api";

type Props = { params: Promise<{ id: string }> };

export default async function PracticeSessionPage({ params }: Props) {
  if (!(await isOwnerSignedIn())) redirect("/login");
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const view = await getPracticeSessionView(id);
  if (!view) notFound();
  return <PracticePlayer initialView={view} />;
}
