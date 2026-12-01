"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

const SOUND_STORAGE_KEY = "fern-sounds-enabled";

type SoundEffectsContextValue = {
  enabled: boolean;
  toggle: () => void;
  playChime: () => void;
};

const SoundEffectsContext = createContext<SoundEffectsContextValue | null>(null);

export function SoundEffectsProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState(false);
  const audioContext = useRef<AudioContext | null>(null);

  useEffect(() => {
    setEnabled(window.localStorage.getItem(SOUND_STORAGE_KEY) !== "false");
  }, []);

  const playChime = useCallback(() => {
    if (!enabled || !window.AudioContext) return;

    const context = audioContext.current ?? new window.AudioContext();
    audioContext.current = context;
    const startAt = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.035, startAt);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.28);
    gain.connect(context.destination);

    [880, 1174].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const noteStart = startAt + index * 0.045;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, noteStart);
      oscillator.connect(gain);
      oscillator.start(noteStart);
      oscillator.stop(startAt + 0.28);
    });
  }, [enabled]);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!(event.target instanceof Element)) return;
      if (
        event.target.closest(
          'a[href], button:not(:disabled), input[type="button"]:not(:disabled), input[type="submit"]:not(:disabled)',
        )
      ) {
        playChime();
      }
    }

    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [playChime]);

  const toggle = useCallback(() => {
    const nextEnabled = !enabled;
    window.localStorage.setItem(SOUND_STORAGE_KEY, String(nextEnabled));
    setEnabled(nextEnabled);
  }, [enabled]);

  const value = useMemo(
    () => ({ enabled, toggle, playChime }),
    [enabled, toggle, playChime],
  );

  return (
    <SoundEffectsContext.Provider value={value}>
      {children}
    </SoundEffectsContext.Provider>
  );
}

export function useSoundEffects() {
  const context = useContext(SoundEffectsContext);
  if (!context) {
    throw new Error("useSoundEffects must be used within a SoundEffectsProvider.");
  }
  return context;
}

export function SoundToggle() {
  const { enabled, toggle } = useSoundEffects();

  return (
    <button
      aria-label={enabled ? "Mute sounds" : "Enable sounds"}
      aria-pressed={enabled}
      className="icon-button sound-toggle"
      onClick={toggle}
      title={enabled ? "Mute sounds" : "Enable sounds"}
      type="button"
    >
      {enabled ? <SoundOnIcon /> : <SoundOffIcon />}
    </button>
  );
}

function SoundOnIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M4 10v4h4l5 4V6l-5 4H4Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      <path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a9 9 0 0 1 0 11" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
    </svg>
  );
}

function SoundOffIcon() {
  return (
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <path d="M4 10v4h4l5 4V6l-5 4H4Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      <path d="m17 9 5 6m0-6-5 6" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
    </svg>
  );
}
