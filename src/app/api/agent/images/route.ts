import { NextResponse } from "next/server";
import {
  authenticateAssistantRequest,
  rateLimitExceededResponse,
  rateLimitHeaders,
} from "@/lib/agent-auth";
import { uploadImage } from "@/lib/image-upload";
import { checkImportRateLimit } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const auth = authenticateAssistantRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const rateLimit = await checkImportRateLimit(auth.apiKey);
    if (!rateLimit.allowed) return rateLimitExceededResponse(rateLimit);
    return await uploadImage(request, rateLimitHeaders(rateLimit));
  } catch (error) {
    console.error("Agent image upload failed.", error);
    return NextResponse.json({ error: "Image upload could not be completed." }, { status: 500 });
  }
}
