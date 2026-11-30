import { NextResponse } from "next/server";
import { z } from "zod";
import { submittedAnswerSchema } from "@/lib/practice-engine";
import {
  practiceErrorResponse,
  readJsonBody,
  requireOwner,
  uuidSchema,
} from "@/lib/practice-api";
import { submitPracticeAnswer } from "@/lib/practice";

type RouteContext = { params: Promise<{ id: string }> };

const answerRequestSchema = z.union([
  z.object({ question_id: uuidSchema, skip: z.literal(true) }).strict(),
  z.object({ question_id: uuidSchema, answer: submittedAnswerSchema }).strict(),
]);

export async function POST(request: Request, { params }: RouteContext) {
  const denied = await requireOwner(request, true);
  if (denied) return denied;
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Practice session not found." }, { status: 404 });
  }
  const read = await readJsonBody(request);
  if ("response" in read) return read.response;
  const parsed = answerRequestSchema.safeParse(read.body);
  if (!parsed.success) {
    return NextResponse.json({ error: "A valid question and answer are required." }, { status: 400 });
  }
  try {
    const submission =
      "skip" in parsed.data ? ({ skip: true } as const) : { answer: parsed.data.answer };
    return NextResponse.json(await submitPracticeAnswer(id, parsed.data.question_id, submission));
  } catch (error) {
    return practiceErrorResponse(error, "Your answer could not be saved.");
  }
}
