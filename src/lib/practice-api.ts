import { NextResponse } from "next/server";
import { z } from "zod";
import { isOwnerSignedIn, sameOriginRequest } from "@/lib/auth";
import { PracticeError } from "@/lib/practice";
import { WORD_TAGS } from "@/lib/validation";

export const PRACTICE_MAX_BODY_BYTES = 4 * 1024;

export const practiceSettingsSchema = z
  .object({
    tag: z.union([z.enum(WORD_TAGS), z.null()]).optional().default(null),
    due_first: z.boolean().optional().default(false),
  })
  .strict();

export const uuidSchema = z.string().uuid();

export async function requireOwner(request: Request, mutation: boolean) {
  if (mutation && !sameOriginRequest(request)) {
    return NextResponse.json({ error: "Request origin was rejected." }, { status: 403 });
  }
  if (!(await isOwnerSignedIn())) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  return null;
}

/** Reads a small JSON body; returns a response on failure. */
export async function readJsonBody(
  request: Request,
): Promise<{ body: unknown } | { response: NextResponse }> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > PRACTICE_MAX_BODY_BYTES) {
    return { response: NextResponse.json({ error: "Request is too large." }, { status: 413 }) };
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > PRACTICE_MAX_BODY_BYTES) {
    return { response: NextResponse.json({ error: "Request is too large." }, { status: 413 }) };
  }
  if (!text.trim()) return { body: {} };
  try {
    return { body: JSON.parse(text) };
  } catch {
    return { response: NextResponse.json({ error: "Invalid JSON request." }, { status: 400 }) };
  }
}

export function practiceErrorResponse(error: unknown, fallback: string) {
  if (error instanceof PracticeError) {
    return NextResponse.json({ error: error.message, ...error.details }, { status: error.status });
  }
  console.error(fallback, error instanceof Error ? error.message : "Unknown error");
  return NextResponse.json({ error: fallback }, { status: 500 });
}
