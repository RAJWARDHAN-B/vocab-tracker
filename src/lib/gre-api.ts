import { NextResponse } from "next/server";
import { z } from "zod";
import { GreError } from "@/lib/gre";
import { GRE_TYPES } from "@/lib/gre-validation";
import { readLimitedBody } from "@/lib/request-body";

export const greListSchema = z.object({
  type: z.enum(GRE_TYPES).optional(),
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(100)).optional().default(20),
  offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)).optional().default(0),
});

export async function readGreBody(
  request: Request,
  maxBytes: number,
): Promise<{ body: unknown } | { response: NextResponse }> {
  try {
    return { body: JSON.parse(await readLimitedBody(request, maxBytes)) as unknown };
  } catch (error) {
    if (error instanceof RangeError || error instanceof SyntaxError) {
      return { response: NextResponse.json({ error: error.message }, { status: error instanceof RangeError ? 413 : 400 }) };
    }
    throw error;
  }
}

export function greErrorResponse(error: unknown, message: string) {
  if (error instanceof GreError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(message, error);
  return NextResponse.json({ error: message }, { status: 500 });
}
