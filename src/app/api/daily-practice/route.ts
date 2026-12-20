import { NextResponse } from "next/server";
import { z } from "zod";
import { answerDailyPractice, getDailyPractice, updateDailyPractice } from "@/lib/daily-practice";
import { submittedAnswerSchema } from "@/lib/practice-engine";
import { practiceErrorResponse, readJsonBody, requireOwner, uuidSchema } from "@/lib/practice-api";

const requestSchema = z.union([
  z.object({ action: z.enum(["start", "ping", "pause"]) }).strict(),
  z.object({ action: z.literal("answer"), question_id: uuidSchema, skip: z.literal(true) }).strict(),
  z.object({ action: z.literal("answer"), question_id: uuidSchema, answer: submittedAnswerSchema }).strict(),
]);

export async function GET(request: Request) {
  const denied = await requireOwner(request, false);
  if (denied) return denied;
  try {
    return NextResponse.json({ daily: await getDailyPractice() }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return practiceErrorResponse(error, "Daily practice could not be loaded.");
  }
}

export async function POST(request: Request) {
  const denied = await requireOwner(request, true);
  if (denied) return denied;
  const read = await readJsonBody(request);
  if ("response" in read) return read.response;
  const parsed = requestSchema.safeParse(read.body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid daily practice request." }, { status: 400 });
  try {
    if (parsed.data.action !== "answer") {
      return NextResponse.json(await updateDailyPractice(parsed.data.action));
    }
    const submission = "skip" in parsed.data ? { skip: true as const } : { answer: parsed.data.answer };
    return NextResponse.json(await answerDailyPractice(parsed.data.question_id, submission));
  } catch (error) {
    return practiceErrorResponse(error, "Daily practice could not be updated.");
  }
}
