import { NextResponse } from "next/server";
import { listGreQuestions } from "@/lib/gre";
import { greErrorResponse, greListSchema } from "@/lib/gre-api";
import { requireOwner } from "@/lib/practice-api";

export async function GET(request: Request) {
  const denied = await requireOwner(request, false);
  if (denied) return denied;
  try {
    const parsed = greListSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return NextResponse.json({ error: "Invalid type or pagination." }, { status: 400 });
    const { type, limit, offset } = parsed.data;
    return NextResponse.json(await listGreQuestions(type, limit, offset), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return greErrorResponse(error, "GRE questions could not be retrieved.");
  }
}
