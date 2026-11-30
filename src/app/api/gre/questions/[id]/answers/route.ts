import { NextResponse } from "next/server";
import { submitGreAnswer } from "@/lib/gre";
import { greErrorResponse, readGreBody } from "@/lib/gre-api";
import { greAnswerSchema } from "@/lib/gre-validation";
import { requireOwner, uuidSchema } from "@/lib/practice-api";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireOwner(request, true);
  if (denied) return denied;
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) return NextResponse.json({ error: "GRE question not found." }, { status: 404 });
    const read = await readGreBody(request, 4096);
    if ("response" in read) return read.response;
    const parsed = greAnswerSchema.safeParse(read.body);
    if (!parsed.success) return NextResponse.json({ error: "Provide an answers array with valid option IDs." }, { status: 400 });
    return NextResponse.json(await submitGreAnswer(id, parsed.data.answers), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return greErrorResponse(error, "Your GRE answer could not be saved.");
  }
}
