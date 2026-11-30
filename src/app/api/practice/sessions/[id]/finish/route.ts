import { NextResponse } from "next/server";
import { z } from "zod";
import {
  practiceErrorResponse,
  readJsonBody,
  requireOwner,
  uuidSchema,
} from "@/lib/practice-api";
import { finishPracticeSession } from "@/lib/practice";

type RouteContext = { params: Promise<{ id: string }> };

const finishSchema = z.object({ action: z.enum(["complete", "abandon"]) }).strict();

export async function POST(request: Request, { params }: RouteContext) {
  const denied = await requireOwner(request, true);
  if (denied) return denied;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Practice session not found." }, { status: 404 });
  }
  const read = await readJsonBody(request);
  if ("response" in read) return read.response;
  const parsed = finishSchema.safeParse(read.body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Action must be complete or abandon." }, { status: 400 });
  }
  try {
    return NextResponse.json(await finishPracticeSession(id, parsed.data.action));
  } catch (error) {
    return practiceErrorResponse(error, "Practice session could not be finished.");
  }
}
