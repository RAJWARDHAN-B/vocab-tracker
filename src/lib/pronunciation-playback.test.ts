import { afterEach, describe, expect, it, vi } from "vitest";
import { playPronunciation, stopPronunciation } from "@/lib/pronunciation-playback";

afterEach(() => {
  stopPronunciation();
  vi.unstubAllGlobals();
});

describe("pronunciation playback", () => {
  it("stops the previous recording, without letting its owner stop the next", () => {
    const pause = vi.fn();
    const play = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("Audio", vi.fn(function () { return { play, pause }; }));
    vi.stubGlobal("window", {});
    const first = Symbol("first");
    const second = Symbol("second");
    playPronunciation(first, "one", "https://example.com/one.mp3", vi.fn());
    playPronunciation(second, "two", "https://example.com/two.mp3", vi.fn());
    expect(pause).toHaveBeenCalledTimes(1);
    stopPronunciation(first);
    expect(pause).toHaveBeenCalledTimes(1);
    stopPronunciation(second);
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it("uses the device voice when a recording is missing", () => {
    const speak = vi.fn();
    vi.stubGlobal("window", { speechSynthesis: { speak, cancel: vi.fn() } });
    vi.stubGlobal("SpeechSynthesisUtterance", vi.fn(function (text: string) { return { text }; }));
    playPronunciation(Symbol(), "lucid", undefined, vi.fn());
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: "lucid", lang: "en" }));
  });

  it("reports blocked playback but ignores failures after navigation", async () => {
    const failure = vi.fn();
    let rejectPlay: (error: Error) => void = () => {};
    const play = vi.fn(() => new Promise<void>((_, reject) => { rejectPlay = reject; }));
    vi.stubGlobal("Audio", vi.fn(function () { return { play, pause: vi.fn() }; }));
    vi.stubGlobal("window", {});
    const owner = Symbol();
    playPronunciation(owner, "one", "https://example.com/one.mp3", failure);
    rejectPlay(new Error("blocked"));
    await Promise.resolve();
    expect(failure).toHaveBeenCalledWith("Playback was blocked. Tap Listen to try again.");
    playPronunciation(owner, "one", "https://example.com/one.mp3", failure);
    stopPronunciation(owner);
    rejectPlay(new Error("blocked"));
    await Promise.resolve();
    expect(failure).toHaveBeenCalledTimes(1);
  });
});
