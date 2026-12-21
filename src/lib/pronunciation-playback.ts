type Playback = { owner: symbol; audio?: HTMLAudioElement };
let playback: Playback | null = null;

export function stopPronunciation(owner?: symbol) {
  if (!playback || (owner && playback.owner !== owner)) return;
  playback.audio?.pause();
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  playback = null;
}

export function playPronunciation(owner: symbol, word: string, audio: string | undefined, onError: (message: string) => void) {
  stopPronunciation();
  const current: Playback = { owner };
  playback = current;
  const fail = (message: string) => {
    if (playback === current) {
      playback = null;
      onError(message);
    }
  };
  if (audio) {
    const player = new Audio(audio);
    current.audio = player;
    player.onerror = () => fail("Audio could not be played. Try again.");
    player.onended = () => { if (playback === current) playback = null; };
    void player.play().catch(() => fail("Playback was blocked. Tap Listen to try again."));
  } else if ("speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined") {
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang = "en";
    utterance.onerror = () => fail("Device voice could not be played. Try again.");
    utterance.onend = () => { if (playback === current) playback = null; };
    window.speechSynthesis.speak(utterance);
  } else {
    fail("Pronunciation is unavailable on this device.");
  }
}
