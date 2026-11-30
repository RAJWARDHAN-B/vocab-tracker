import { notFound, redirect } from "next/navigation";
import { GrePlayer } from "@/components/gre-player";
import { isOwnerSignedIn } from "@/lib/auth";
import { getGreQuestion } from "@/lib/gre";
import { uuidSchema } from "@/lib/practice-api";

export default async function GreQuestionPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isOwnerSignedIn())) redirect("/login");
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const view = await getGreQuestion(id);
  if (!view) notFound();
  return <GrePlayer initialView={view} key={id} />;
}
