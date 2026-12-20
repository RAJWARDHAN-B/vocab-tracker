"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { DailyPracticeView } from "@/lib/daily-practice";

export function StudyTimer() {
  const [daily, setDaily] = useState<DailyPracticeView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/daily-practice", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = (await response.json()) as { daily: DailyPracticeView | null; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Daily practice could not be loaded.");
        setDaily(result.daily);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Daily practice could not be loaded.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const goal = daily?.goalMs ?? 300_000;
  const remaining = Math.max(0, goal - (daily?.elapsedMs ?? 0));
  const seconds = Math.ceil(remaining / 1000);
  const done = daily?.completed ?? false;
  const progress = (goal - remaining) / goal;
  const circumference = 2 * Math.PI * 52;

  return (
    <section className="card timer-card" aria-labelledby="timer-heading">
      <div className="timer-ring" aria-label={`${Math.round(progress * 100)}% complete`} role="img">
        <svg viewBox="0 0 120 120" width="100%" height="100%">
          <circle className="ring-track" cx="60" cy="60" r="52" />
          <circle className="ring-fill" cx="60" cy="60" r="52" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress)} />
        </svg>
        <div className="timer-display">{done ? <span className="timer-done">✓</span> : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</div>
      </div>
      <div className="timer-copy">
        <p className="eyebrow">Daily practice</p>
        <h2 id="timer-heading">5 minutes a day</h2>
        <p className="muted">{done ? "Today’s practice is complete. See you tomorrow!" : "Learn recent words and revisit the ones you missed."}</p>
        {error && <p className="error-message" role="alert">{error}</p>}
        {!done && !loading && !error && <Link className="button button-primary" href="/daily-practice">{daily ? "Resume practice" : "Start practice"}</Link>}
      </div>
    </section>
  );
}
