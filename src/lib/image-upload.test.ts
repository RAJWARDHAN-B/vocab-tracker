import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  isOwnerSignedIn: vi.fn(),
  sameOriginRequest: vi.fn(),
}));
vi.mock("@/lib/rate-limit", () => ({
  checkImportRateLimit: vi.fn(),
}));

import { POST as uploadAgentImage } from "@/app/api/agent/images/route";
import { POST as uploadOwnerImage } from "@/app/api/images/route";
import { isOwnerSignedIn, sameOriginRequest } from "@/lib/auth";
import { MAX_IMAGE_BYTES } from "@/lib/image-upload";
import { checkImportRateLimit } from "@/lib/rate-limit";
import { wordInputSchema } from "@/lib/validation";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

function request(body: Uint8Array = png, headers: Record<string, string> = {}) {
  return new Request("https://fern.example/api/agent/images", {
    method: "POST",
    headers: { "Content-Type": "image/png", ...headers },
    body: new Uint8Array(body),
  });
}

beforeEach(() => {
  vi.stubEnv("ASSISTANT_API_KEY", "test-agent-key");
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-storage-key");
  vi.stubEnv("SUPABASE_STORAGE_BUCKET", "vocabulary-images");
  vi.mocked(checkImportRateLimit).mockResolvedValue({
    allowed: true, limit: 60, remaining: 59, retryAfterSeconds: 1,
  });
  vi.mocked(isOwnerSignedIn).mockResolvedValue(true);
  vi.mocked(sameOriginRequest).mockReturnValue(true);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("image uploads", () => {
  it("authenticates both upload routes before accessing storage", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await uploadAgentImage(request())).status).toBe(401);
    vi.mocked(isOwnerSignedIn).mockResolvedValue(false);
    expect((await uploadOwnerImage(request())).status).toBe(401);
    vi.mocked(sameOriginRequest).mockReturnValue(false);
    expect((await uploadOwnerImage(request())).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uploads a valid image and returns a URL accepted by word imports", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await uploadAgentImage(request(png, { Authorization: "Bearer test-agent-key" }));
    expect(response.status).toBe(201);
    expect(response.headers.get("x-ratelimit-remaining")).toBe("59");
    const { image_url } = await response.json();
    expect(image_url).toMatch(/^https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/vocabulary-images\/[a-f0-9-]+\.png$/);
    expect(wordInputSchema.safeParse({
      word: "example", meaning: "A sample", example: "A sample example",
      in_a_sentence: "This is an example.", image_url,
    }).success).toBe(true);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(image_url.replace("/object/public/", "/object/"));
    expect(options.headers.Authorization).toBe("Bearer test-storage-key");
    expect(options.body).toEqual(png);
  });

  it("rejects mismatched, unsupported and oversized images without uploading", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await uploadOwnerImage(request(new Uint8Array([1, 2, 3])))).status).toBe(400);
    expect((await uploadOwnerImage(request(png, { "Content-Type": "image/svg+xml" }))).status).toBe(415);
    expect((await uploadOwnerImage(request(new Uint8Array(MAX_IMAGE_BYTES + 1)))).status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports storage configuration and upload failures", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect((await uploadOwnerImage(request())).status).toBe(503);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-storage-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 500 })));
    expect((await uploadOwnerImage(request())).status).toBe(502);
  });

  it("enforces the shared agent import rate limit", async () => {
    vi.mocked(checkImportRateLimit).mockResolvedValue({
      allowed: false, limit: 60, remaining: 0, retryAfterSeconds: 10,
    });
    const response = await uploadAgentImage(request(png, { Authorization: "Bearer test-agent-key" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("10");
  });
});
