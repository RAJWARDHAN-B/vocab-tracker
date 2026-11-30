import { NextResponse } from "next/server";
import { isOwnerSignedIn, sameOriginRequest } from "@/lib/auth";
import { uploadImage } from "@/lib/image-upload";

export async function POST(request: Request) {
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ error: "Request origin was rejected." }, { status: 403 });
  }
  if (!(await isOwnerSignedIn())) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  return uploadImage(request);
}
