import { NextResponse } from "next/server";
import { practiceErrorResponse, requireOwner, uuidSchema } from "@/lib/practice-api";
import { getPracticeSessionView } from "@/lib/practice";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  const denied = await requireOwner(request, false);
  if (denied) return denied;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Practice session not found." }, { status: 404 });
  }
  try {
    const view = await getPracticeSessionView(id);
    if (!view) return NextResponse.json({ error: "Practice session not found." }, { status: 404 });
    return NextResponse.json(view);
  } catch (error) {
    return practiceErrorResponse(error, "Practice session could not be loaded.");
  }
}
