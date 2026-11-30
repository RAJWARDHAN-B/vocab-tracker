import { NextResponse } from "next/server";
import { practiceErrorResponse, requireOwner, uuidSchema } from "@/lib/practice-api";
import { replacePracticeQuestion } from "@/lib/practice";

type RouteContext = { params: Promise<{ id: string; questionId: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  const denied = await requireOwner(request, true);
  if (denied) return denied;
  const { id, questionId } = await params;
  if (!uuidSchema.safeParse(id).success || !uuidSchema.safeParse(questionId).success) {
    return NextResponse.json({ error: "Question not found." }, { status: 404 });
  }
  try {
    return NextResponse.json(await replacePracticeQuestion(id, questionId));
  } catch (error) {
    return practiceErrorResponse(error, "The question could not be replaced.");
  }
}
