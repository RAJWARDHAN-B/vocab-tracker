import type { PronunciationRecording } from "@/lib/pronunciation";

type Playback = { owner: symbol; audio?: HTMLAudioElement };
let playback: Playback | null = null;

export function stopPronunciation(owner?: symbol) {
  if (!playback || (owner && playback.owner !== owner)) return;
  playback.audio?.pause();
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  playback = null;
}

export function playPronunciation(
  owner: symbol,
  word: string,
  recordings: PronunciationRecording[],
  onError: (message: string) => void,
  onPlayback: (recording: PronunciationRecording | null, failedRecordings: boolean) => void,
) {
  stopPronunciation();
  const current: Playback = { owner };
  playback = current;
  const fail = (message: string) => {
    if (playback === current) {
      playback = null;
      onError(message);
    }
  };
  function playDeviceVoice() {
    if (playback !== current) return;
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      fail("Pronunciation is unavailable on this device.");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(word);
    const voices = window.speechSynthesis.getVoices();
    const english = voices.filter((voice) => /^en(?:[-_]|$)/i.test(voice.lang));
    const voice = ["en-us", "en-gb", "en-au"]
      .map((language) => english.find((item) => item.lang.toLowerCase().replace("_", "-") === language))
      .find((item) => item !== undefined) ?? english[0];
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? "en-US";
    utterance.onerror = () => fail("Device voice could not be played. Try again.");
    utterance.onend = () => { if (playback === current) playback = null; };
    window.speechSynthesis.speak(utterance);
    onPlayback(null, recordings.length > 0);
  }

  function tryRecording(index: number) {
    if (playback !== current) return;
    const recording = recordings[index];
    if (!recording) {
      current.audio = undefined;
      playDeviceVoice();
      return;
    }
    const player = new Audio(recording.audio);
    current.audio = player;
    const next = () => {
      if (playback !== current || current.audio !== player) return;
      current.audio = undefined;
      player.pause();
      tryRecording(index + 1);
    };
    player.onerror = next;
    player.onended = () => { if (playback === current && current.audio === player) playback = null; };
    void player.play().then(() => {
      if (playback === current && current.audio === player) onPlayback(recording, index > 0);
    }).catch((error: unknown) => {
      if (playback !== current || current.audio !== player) return;
      if (error instanceof Error && error.name === "NotAllowedError") {
        fail("Playback was blocked. Tap Listen to try again.");
      } else {
        next();
      }
    });
  }
  tryRecording(0);
}
