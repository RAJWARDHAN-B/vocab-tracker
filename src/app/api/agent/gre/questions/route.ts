import { NextResponse } from "next/server";
import { authenticateAssistantRequest, rateLimitExceededResponse, rateLimitHeaders } from "@/lib/agent-auth";
import { createGreQuestion, listGreQuestions } from "@/lib/gre";
import { greErrorResponse, greListSchema, readGreBody } from "@/lib/gre-api";
import { GRE_MAX_BODY_BYTES, greImportSchema, greQuestionSchema } from "@/lib/gre-validation";
import { checkAgentReadRateLimit, checkImportRateLimit } from "@/lib/rate-limit";

export async function GET(request: Request) {
  const auth = authenticateAssistantRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const rate = await checkAgentReadRateLimit(auth.apiKey);
    if (!rate.allowed) return rateLimitExceededResponse(rate);
    const parsed = greListSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return NextResponse.json({ error: "Invalid type or pagination.", details: parsed.error.issues }, { status: 400 });
    const { type, limit, offset } = parsed.data;
    return NextResponse.json(await listGreQuestions(type, limit, offset, true), {
      headers: { "Cache-Control": "private, no-store", ...rateLimitHeaders(rate) },
    });
  } catch (error) {
    return greErrorResponse(error, "GRE questions could not be retrieved.");
  }
}

export async function POST(request: Request) {
  const auth = authenticateAssistantRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const rate = await checkImportRateLimit(auth.apiKey);
    if (!rate.allowed) return rateLimitExceededResponse(rate);
    const read = await readGreBody(request, GRE_MAX_BODY_BYTES);
    if ("response" in read) return read.response;
    const parsed = greImportSchema.safeParse(read.body);
    if (!parsed.success) return NextResponse.json({ error: "Expected 1 to 50 questions.", details: parsed.error.issues }, { status: 400 });
    const results = [];
    for (const [index, raw] of parsed.data.questions.entries()) {
      const question = greQuestionSchema.safeParse(raw);
      results.push(question.success
        ? { index, ...await createGreQuestion(question.data) }
        : { index, status: "invalid", errors: question.error.issues });
    }
    return NextResponse.json({ results }, { headers: rateLimitHeaders(rate) });
  } catch (error) {
    return greErrorResponse(error, "GRE import could not be completed.");
  }
}
