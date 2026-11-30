import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

function imageExtension(type: string, bytes: Uint8Array) {
  if (type === "image/jpeg" && bytes.length >= 3 &&
      bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (type === "image/png" && bytes.length >= 8 &&
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, i) => bytes[i] === value)) return "png";
  if (type === "image/webp" && bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "webp";
  return null;
}

async function readImage(request: Request): Promise<Uint8Array<ArrayBuffer>> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_IMAGE_BYTES) {
      await reader.cancel();
      throw new RangeError("Image exceeds the 4 MiB limit.");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function uploadImage(request: Request, headers?: HeadersInit) {
  const type = request.headers.get("content-type")?.toLowerCase().trim() ?? "";
  if (!(IMAGE_TYPES as readonly string[]).includes(type)) {
    return NextResponse.json({ error: "Use a JPEG, PNG, or WebP image." }, { status: 415, headers });
  }
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "Image exceeds the 4 MiB limit." }, { status: 413, headers });
  }

  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = await readImage(request);
  } catch (error) {
    if (error instanceof RangeError) {
      return NextResponse.json({ error: error.message }, { status: 413, headers });
    }
    console.error("Image request could not be read.", error);
    return NextResponse.json({ error: "Image could not be read." }, { status: 400, headers });
  }
  const extension = imageExtension(type, bytes);
  if (!extension) {
    return NextResponse.json({ error: "Image contents do not match the selected type." }, { status: 400, headers });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_STORAGE_BUCKET;
  if (!supabaseUrl || !serviceKey || !bucket || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$/.test(bucket) || bucket.includes("..")) {
    console.error("Supabase Storage is not configured.");
    return NextResponse.json({ error: "Image storage is not configured." }, { status: 503, headers });
  }
  let baseUrl: URL;
  try {
    baseUrl = new URL(supabaseUrl);
    if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password || baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash) {
      throw new Error("Invalid Supabase URL.");
    }
  } catch {
    console.error("Invalid Supabase Storage URL.");
    return NextResponse.json({ error: "Image storage is not configured." }, { status: 503, headers });
  }
  const objectPath = `${encodeURIComponent(bucket)}/${randomUUID()}.${extension}`;
  const uploadUrl = new URL(`/storage/v1/object/${objectPath}`, baseUrl);
  try {
    const response = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "Content-Type": type,
        "Cache-Control": "max-age=31536000",
        "x-upsert": "false",
      },
      body: bytes,
      redirect: "error",
    });
    if (!response.ok) {
      console.error("Supabase image upload failed.", response.status);
      return NextResponse.json({ error: "Image could not be uploaded." }, { status: 502, headers });
    }
    const imageUrl = new URL(`/storage/v1/object/public/${objectPath}`, baseUrl).toString();
    return NextResponse.json({ image_url: imageUrl }, { status: 201, headers });
  } catch (error) {
    console.error("Supabase image upload failed.", error);
    return NextResponse.json({ error: "Image storage could not be reached." }, { status: 502, headers });
  }
}
