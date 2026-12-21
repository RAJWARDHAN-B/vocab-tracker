import { afterEach, describe, expect, it, vi } from "vitest";
import { lookupPronunciation } from "@/lib/pronunciation";

afterEach(() => vi.unstubAllGlobals());

describe("pronunciation lookup", () => {
  it("chooses a usable recording, retains its attribution, and caches normalized words", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([{
      phonetics: [
        { text: "/first/", audio: "" },
        { text: "/second/", audio: "https://example.com/audio.mp3", sourceUrl: "https://example.com/source", license: { name: "CC BY", url: "https://example.com/license" } },
      ],
      sourceUrls: ["https://example.com/word"],
      license: { name: "CC BY-SA", url: "https://example.com/text-license" },
    }])));
    vi.stubGlobal("fetch", fetchMock);

    const result = await lookupPronunciation("  Unique Test Word  ");
    expect(result).toMatchObject({
      phonetic: "/second/",
      recordings: [{
        audio: "https://example.com/audio.mp3",
        sourceUrl: "https://example.com/source",
        licenseName: "CC BY",
      }],
      phoneticSourceUrl: "https://example.com/word",
      phoneticLicenseName: "CC BY-SA",
    });
    expect(await lookupPronunciation("unique test word")).toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("https://api.dictionaryapi.dev/api/v2/entries/en/unique%20test%20word", expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it("handles missing recordings and rejects unsafe audio URLs", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([{
      phonetics: [{ text: "/test/", audio: "javascript:alert(1)" }],
    }]))));
    expect(await lookupPronunciation("missing-recording-test")).toMatchObject({ phonetic: "/test/", recordings: [] });
  });

  it("orders US, UK, Australian, and other recordings without duplicating URLs", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([{
      phonetics: [
        { audio: "https://example.com/word-other.mp3" },
        { audio: "https://example.com/word-au.mp3" },
        { audio: "https://example.com/word-gb.mp3" },
        { audio: "https://example.com/word--_us_1.mp3" },
        { audio: "https://example.com/word--_us_1.mp3" },
      ],
    }]))));
    const result = await lookupPronunciation("accent-order-test");
    expect(result.recordings?.map((recording) => recording.audio)).toEqual([
      "https://example.com/word--_us_1.mp3",
      "https://example.com/word-gb.mp3",
      "https://example.com/word-au.mp3",
      "https://example.com/word-other.mp3",
    ]);
  });

  it("caches not-found results but retries failed or malformed responses", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("", { status: 404 }))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ phonetics: [] }])));
    vi.stubGlobal("fetch", fetchMock);
    expect(await lookupPronunciation("not-found-test")).toEqual({});
    expect(await lookupPronunciation("not-found-test")).toEqual({});
    await expect(lookupPronunciation("retry-test")).rejects.toThrow("unexpected response");
    await expect(lookupPronunciation("retry-test")).resolves.toMatchObject({ recordings: [] });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
