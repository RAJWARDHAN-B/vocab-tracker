import { NextResponse } from "next/server";
import {
  practiceErrorResponse,
  practiceSettingsSchema,
  readJsonBody,
  requireOwner,
} from "@/lib/practice-api";
import {
  createPracticeSession,
  getActivePracticeSession,
  getPracticeSessionView,
} from "@/lib/practice";

export async function GET(request: Request) {
  const denied = await requireOwner(request, false);
  if (denied) return denied;
  try {
    return NextResponse.json({ active: await getActivePracticeSession() });
  } catch (error) {
    return practiceErrorResponse(error, "Practice sessions could not be loaded.");
  }
}

export async function POST(request: Request) {
  const denied = await requireOwner(request, true);
  if (denied) return denied;
  const read = await readJsonBody(request);
  if ("response" in read) return read.response;
  const parsed = practiceSettingsSchema.safeParse(read.body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a valid word type." }, { status: 400 });
  }
  try {
    const created = await createPracticeSession({
      tag: parsed.data.tag,
      dueFirst: parsed.data.due_first,
    });
    if (created.kind === "empty") {
      return NextResponse.json(
        {
          error: parsed.data.tag
            ? "No practice questions can be built for this word type. Clear the filter or add more words."
            : "Add a few words to your collection to start practicing.",
          code: "no_eligible_questions",
        },
        { status: 422 },
      );
    }
    const view = await getPracticeSessionView(created.id);
    return NextResponse.json(view, { status: 201 });
  } catch (error) {
    return practiceErrorResponse(error, "Practice session could not be started.");
  }
}
