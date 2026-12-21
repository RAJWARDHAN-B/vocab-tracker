import { z } from "zod";

export type PronunciationRecording = {
  audio: string;
  sourceUrl?: string;
  licenseName?: string;
  licenseUrl?: string;
};

export type Pronunciation = {
  phonetic?: string;
  recordings?: PronunciationRecording[];
  phoneticSourceUrl?: string;
  phoneticLicenseName?: string;
  phoneticLicenseUrl?: string;
};

const licenseSchema = z.object({ name: z.string().optional(), url: z.string().optional() });
const entriesSchema = z.array(z.object({
  phonetic: z.string().optional(),
  phonetics: z.array(z.object({
    text: z.string().optional(),
    audio: z.string().optional(),
    sourceUrl: z.string().optional(),
    license: licenseSchema.optional(),
  })).optional(),
  sourceUrls: z.array(z.string()).optional(),
  license: licenseSchema.optional(),
}));

const cache = new Map<string, Promise<Pronunciation>>();

function httpsUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value.startsWith("//") ? `https:${value}` : value);
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function accentPriority(url: string): number {
  const filename = new URL(url).pathname.split("/").pop()?.toLowerCase() ?? "";
  if (/[-_]us(?:[-_.]|$)/.test(filename)) return 0;
  if (/[-_](?:uk|gb)(?:[-_.]|$)/.test(filename)) return 1;
  if (/[-_](?:au|aus)(?:[-_.]|$)/.test(filename)) return 2;
  return 3;
}

export async function lookupPronunciation(word: string): Promise<Pronunciation> {
  const key = word.trim().toLocaleLowerCase("en");
  if (!key) throw new Error("A word is required for pronunciation.");
  const cached = cache.get(key);
  if (cached) return cached;

  const request = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response: Response;
    try {
      response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`, {
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
    if (response.status === 404) return {};
    if (!response.ok) throw new Error("Pronunciation lookup failed.");
    const parsed = entriesSchema.safeParse(await response.json());
    if (!parsed.success) throw new Error("Pronunciation lookup returned an unexpected response.");
    const entries = parsed.data;
    const phonetics = entries.flatMap((entry) => (entry.phonetics ?? []).map((item) => ({ item, entry })));
    const recorded = phonetics.flatMap(({ item, entry }) => {
      const audio = httpsUrl(item.audio);
      return audio ? [{ item, entry, audio }] : [];
    }).sort((a, b) => accentPriority(a.audio) - accentPriority(b.audio));
    const seen = new Set<string>();
    const recordings = recorded.flatMap(({ item, audio }) => {
      if (seen.has(audio)) return [];
      seen.add(audio);
      return [{
        audio,
        sourceUrl: httpsUrl(item.sourceUrl),
        licenseName: item.license?.name,
        licenseUrl: httpsUrl(item.license?.url),
      }];
    });
    const transcription = (recorded[0]?.item.text && recorded[0]) || phonetics.find(({ item }) => item.text);
    const transcriptionEntry = transcription?.entry ?? entries.find((entry) => entry.phonetic);
    return {
      phonetic: transcription?.item.text || transcriptionEntry?.phonetic,
      recordings,
      phoneticSourceUrl: httpsUrl(transcriptionEntry?.sourceUrls?.[0]),
      phoneticLicenseName: transcriptionEntry?.license?.name,
      phoneticLicenseUrl: httpsUrl(transcriptionEntry?.license?.url),
    };
  })();
  cache.set(key, request);
  try {
    return await request;
  } catch (error) {
    cache.delete(key);
    throw error;
  }
}
