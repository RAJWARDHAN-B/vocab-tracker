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

const CUES = {
  turn: { notes: [392], duration: 0.1, gap: 0 },
  reveal: { notes: [523, 784], duration: 0.15, gap: 0.06 },
  correct: { notes: [659, 880, 1047], duration: 0.18, gap: 0.07 },
  incorrect: { notes: [440, 330], duration: 0.17, gap: 0.09 },
  skipped: { notes: [349], duration: 0.13, gap: 0 },
  saved: { notes: [587, 587], duration: 0.12, gap: 0.09 },
  complete: { notes: [523, 659, 784, 1047], duration: 0.22, gap: 0.085 },
};

type SoundCue = keyof typeof CUES;

type SoundEffectsContextValue = {
  enabled: boolean;
  toggle: () => void;
  prepareSound: () => void;
  playSound: (cue: SoundCue) => void;
};

const SoundEffectsContext = createContext<SoundEffectsContextValue | null>(null);

export function SoundEffectsProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabled] = useState(false);
  const enabledRef = useRef(false);
  const audioContext = useRef<AudioContext | null>(null);

  useEffect(() => {
    enabledRef.current = window.localStorage.getItem(SOUND_STORAGE_KEY) !== "false";
    setEnabled(enabledRef.current);
  }, []);

  const prepareSound = useCallback(() => {
    if (!enabledRef.current || !window.AudioContext) return;
    // Resume during the gesture so feedback can play after a request finishes.
    let context = audioContext.current;
    if (!context) {
      try {
        context = new window.AudioContext();
        audioContext.current = context;
      } catch (error) {
        console.warn("Could not initialize sound effects.", error);
        return;
      }
    }
    if (context.state !== "running") {
      void context.resume().catch((error: unknown) => console.warn("Could not resume sound effects.", error));
    }
  }, []);

  const playSound = useCallback((cue: SoundCue) => {
    if (!enabledRef.current) return;
    prepareSound();
    const context = audioContext.current;
    if (!context) return;

    const { notes, duration, gap } = CUES[cue];
    const start = context.currentTime;
    for (const [index, frequency] of notes.entries()) {
      const noteStart = start + index * gap;
      const noteEnd = noteStart + duration;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.001, noteStart);
      gain.gain.exponentialRampToValueAtTime(0.035, noteStart + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, noteEnd);
      gain.connect(context.destination);

      const oscillator = context.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, noteStart);
      oscillator.connect(gain);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
      oscillator.start(noteStart);
      oscillator.stop(noteEnd);
    }
  }, [prepareSound]);

  const toggle = useCallback(() => {
    const nextEnabled = !enabledRef.current;
    window.localStorage.setItem(SOUND_STORAGE_KEY, String(nextEnabled));
    enabledRef.current = nextEnabled;
    setEnabled(nextEnabled);
  }, []);

  const value = useMemo(
    () => ({ enabled, toggle, prepareSound, playSound }),
    [enabled, toggle, prepareSound, playSound],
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
