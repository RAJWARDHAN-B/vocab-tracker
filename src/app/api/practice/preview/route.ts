import { NextResponse } from "next/server";
import { practiceErrorResponse, practiceSettingsSchema, requireOwner } from "@/lib/practice-api";
import { previewPractice } from "@/lib/practice";

export async function GET(request: Request) {
  const denied = await requireOwner(request, false);
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  const parsed = practiceSettingsSchema.safeParse({
    tag: params.get("tag") || null,
    due_first: params.get("due_first") === "1",
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a valid word type." }, { status: 400 });
  }
  try {
    const preview = await previewPractice({
      tag: parsed.data.tag,
      dueFirst: parsed.data.due_first,
    });
    return NextResponse.json(preview);
  } catch (error) {
    return practiceErrorResponse(error, "Practice preview could not be loaded.");
  }
}
