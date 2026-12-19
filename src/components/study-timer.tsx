"use client";

import { useCallback, useEffect, useState } from "react";
import { useSoundEffects } from "@/components/sound-effects";
import { studyElapsedMs } from "@/lib/time";

type StudySession = {
  id: string;
  localDay: string;
  startedAt: string;
  completedAt: string | null;
};

type TimerState = {
  goalMs: number;
  serverNow: string;
  observedAt: number;
  session: StudySession | null;
};

export function StudyTimer() {
  const { prepareSound, playSound } = useSoundEffects();
  const [state, setState] = useState<TimerState | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/study-session", { cache: "no-store" });
      const result = (await response.json()) as Omit<TimerState, "observedAt"> & { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Timer status could not be loaded.");
      const observedAt = performance.now();
      setState({ ...result, observedAt });
      setNow(observedAt);
      setError("");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Timer status could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const clock = window.setInterval(() => setNow(performance.now()), 1000);
    const dayRefresh = window.setInterval(() => void refresh(), 60_000);
    return () => {
      window.clearInterval(clock);
      window.clearInterval(dayRefresh);
    };
  }, [refresh]);

  const session = state?.session ?? null;
  const elapsed = state && session ? studyElapsedMs(session.startedAt, state.serverNow, state.observedAt, now) : 0;
  const remaining = Math.max(0, (state?.goalMs ?? 300_000) - elapsed);

  async function start() {
    setError("");
    try {
      const response = await fetch("/api/study-session", { method: "POST" });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Timer could not start.");
      await refresh();
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : "Timer could not start.");
    }
  }

  async function complete() {
    if (!session) return;
    prepareSound();
    setError("");
    try {
      const response = await fetch("/api/study-session/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: session.id }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Timer could not be completed.");
      playSound("complete");
      await refresh();
    } catch (completeError) {
      setError(completeError instanceof Error ? completeError.message : "Timer could not be completed.");
    }
  }

  const done = Boolean(session?.completedAt);
  const remainingSeconds = Math.ceil(remaining / 1000);
  const minutes = Math.floor(remainingSeconds / 60).toString().padStart(2, "0");
  const seconds = (remainingSeconds % 60).toString().padStart(2, "0");
  const progress = done ? 100 : Math.min(100, (elapsed / (state?.goalMs ?? 300_000)) * 100);

  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  return (
    <section className="card timer-card" aria-labelledby="timer-heading">
      <div className="timer-ring" aria-label={`${Math.round(progress)}% complete`} role="img">
        <svg viewBox="0 0 120 120" width="100%" height="100%">
          <circle className="ring-track" cx="60" cy="60" r={radius} />
          <circle
            className="ring-fill"
            cx="60"
            cy="60"
            r={radius}
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - progress / 100)}
          />
        </svg>
        <div className="timer-display" aria-live="polite">
          {done ? <span className="timer-done">✓</span> : `${minutes}:${seconds}`}
        </div>
      </div>
      <div className="timer-copy">
        <p className="eyebrow">Daily goal</p>
        <h2 id="timer-heading">5 minutes a day</h2>
        <p className="muted">
          {done ? "Today\u2019s session is complete. See you tomorrow!" : session ? "Your study session is in progress." : "Small daily sessions grow big vocabularies."}
        </p>
        {error && <p className="error-message" role="alert">{error}</p>}
        {!session && (
          <button className="button button-primary" disabled={loading} onClick={start}>
            Start today&apos;s timer
          </button>
        )}
        {session && !done && remaining === 0 && (
          <button className="button button-primary" onClick={complete}>
            Complete session
          </button>
        )}
        {session && !done && remaining > 0 && (
          <p className="label-hint">Timer continues if you refresh this page.</p>
        )}
      </div>
    </section>
  );
}
