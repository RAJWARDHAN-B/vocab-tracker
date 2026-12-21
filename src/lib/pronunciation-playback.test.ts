import { afterEach, describe, expect, it, vi } from "vitest";
import { playPronunciation, stopPronunciation } from "@/lib/pronunciation-playback";

const first = { audio: "https://example.com/word-us.mp3" };
const second = { audio: "https://example.com/word-uk.mp3" };

afterEach(() => {
  stopPronunciation();
  vi.unstubAllGlobals();
});

describe("pronunciation playback", () => {
  it("stops the previous recording without letting its owner stop the next", () => {
    const pause = vi.fn();
    const play = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("Audio", vi.fn(function () { return { play, pause }; }));
    vi.stubGlobal("window", {});
    const owner1 = Symbol("first");
    const owner2 = Symbol("second");
    playPronunciation(owner1, "one", [first], vi.fn(), vi.fn());
    playPronunciation(owner2, "two", [second], vi.fn(), vi.fn());
    expect(pause).toHaveBeenCalledTimes(1);
    stopPronunciation(owner1);
    expect(pause).toHaveBeenCalledTimes(1);
    stopPronunciation(owner2);
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it("tries the next recording when the preferred recording fails", async () => {
    const AudioMock = vi.fn(function (url: string) {
      return {
        play: url === first.audio ? vi.fn().mockRejectedValue(new Error("unavailable")) : vi.fn().mockResolvedValue(undefined),
        pause: vi.fn(),
      };
    });
    vi.stubGlobal("Audio", AudioMock);
    vi.stubGlobal("window", {});
    const onPlayback = vi.fn();
    const onError = vi.fn();
    playPronunciation(Symbol(), "word", [first, second], onError, onPlayback);
    await vi.waitFor(() => expect(onPlayback).toHaveBeenCalledWith(second, true));
    expect(AudioMock.mock.calls.map(([url]) => url)).toEqual([first.audio, second.audio]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("uses a preferred device voice when recordings fail", async () => {
    const speak = vi.fn();
    const us = { lang: "en-US" };
    vi.stubGlobal("Audio", vi.fn(function () {
      return { play: vi.fn().mockRejectedValue(new Error("unavailable")), pause: vi.fn() };
    }));
    vi.stubGlobal("window", { speechSynthesis: { speak, cancel: vi.fn(), getVoices: () => [{ lang: "en-GB" }, us, { lang: "en-AU" }] } });
    vi.stubGlobal("SpeechSynthesisUtterance", vi.fn(function (text: string) { return { text }; }));
    const onPlayback = vi.fn();
    playPronunciation(Symbol(), "fester", [first], vi.fn(), onPlayback);
    await vi.waitFor(() => expect(onPlayback).toHaveBeenCalledWith(null, true));
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: "fester", lang: "en-US", voice: us }));
  });

  it("reports blocked playback without trying other recordings", async () => {
    const AudioMock = vi.fn(function () {
      return { play: vi.fn().mockRejectedValue(Object.assign(new Error("blocked"), { name: "NotAllowedError" })), pause: vi.fn() };
    });
    vi.stubGlobal("Audio", AudioMock);
    vi.stubGlobal("window", {});
    const failure = vi.fn();
    playPronunciation(Symbol(), "word", [first, second], failure, vi.fn());
    await vi.waitFor(() => expect(failure).toHaveBeenCalledWith("Playback was blocked. Tap Listen to try again."));
    expect(AudioMock).toHaveBeenCalledTimes(1);
  });

  it("reports when recordings fail and no device voice is available", async () => {
    vi.stubGlobal("Audio", vi.fn(function () {
      return { play: vi.fn().mockRejectedValue(new Error("unavailable")), pause: vi.fn() };
    }));
    vi.stubGlobal("window", {});
    const failure = vi.fn();
    playPronunciation(Symbol(), "word", [first], failure, vi.fn());
    await vi.waitFor(() => expect(failure).toHaveBeenCalledWith("Pronunciation is unavailable on this device."));
  });

  it("does not start a fallback after the user navigates away", async () => {
    let rejectPlay: (error: Error) => void = () => {};
    const AudioMock = vi.fn(function () {
      return { play: () => new Promise<void>((_, reject) => { rejectPlay = reject; }), pause: vi.fn() };
    });
    vi.stubGlobal("Audio", AudioMock);
    vi.stubGlobal("window", {});
    const owner = Symbol();
    const onPlayback = vi.fn();
    const onError = vi.fn();
    playPronunciation(owner, "word", [first, second], onError, onPlayback);
    stopPronunciation(owner);
    rejectPlay(new Error("unavailable"));
    await Promise.resolve();
    expect(AudioMock).toHaveBeenCalledTimes(1);
    expect(onPlayback).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });
});
