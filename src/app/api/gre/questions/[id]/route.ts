import { NextResponse } from "next/server";
import { getGreQuestion } from "@/lib/gre";
import { greErrorResponse } from "@/lib/gre-api";
import { requireOwner, uuidSchema } from "@/lib/practice-api";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireOwner(request, false);
  if (denied) return denied;
  try {
    const { id } = await params;
    const view = uuidSchema.safeParse(id).success ? await getGreQuestion(id) : null;
    return view
      ? NextResponse.json(view, { headers: { "Cache-Control": "private, no-store" } })
      : NextResponse.json({ error: "GRE question not found." }, { status: 404 });
  } catch (error) {
    return greErrorResponse(error, "GRE question could not be retrieved.");
  }
}
