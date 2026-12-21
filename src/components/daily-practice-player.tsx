"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, CheckIcon, CloseIcon } from "@/components/icons";
import { useSoundEffects } from "@/components/sound-effects";
import { PronunciationControl, PronunciationSettingsMenu } from "@/components/pronunciation";
import { tileColor } from "@/lib/colors";
import type { DailyPracticeResult, DailyPracticeView } from "@/lib/daily-practice";
import type { SubmittedAnswer } from "@/lib/practice-engine";

type Reply = DailyPracticeView & { result?: DailyPracticeResult };

export function DailyPracticePlayer() {
  const router = useRouter();
  const { playSound, prepareSound } = useSoundEffects();
  const [view, setView] = useState<DailyPracticeView | null>(null);
  const [feedback, setFeedback] = useState<DailyPracticeResult | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [syncError, setSyncError] = useState("");
  const [badImageQuestion, setBadImageQuestion] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [clock, setClock] = useState(0);
  const observed = useRef(0);
  const mounted = useRef(false);
  const answeredQuestion = useRef<DailyPracticeView["current"]>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const request = useCallback((body: object, keepalive = false): Promise<Reply> => {
    const operation = queue.current.then(async () => {
      const response = await fetch("/api/daily-practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive,
      });
      const data = (await response.json()) as Reply & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Daily practice could not be updated.");
      if (mounted.current) {
        observed.current = performance.now();
        setClock(observed.current);
        setView(data);
      }
      return data;
    });
    queue.current = operation.then(() => undefined, () => undefined);
    return operation;
  }, []);

  useEffect(() => {
    mounted.current = true;
    let started = false;
    function syncAction(action: "start" | "ping" | "pause") {
      void request({ action }, action === "pause").then(() => {
        if (mounted.current) setSyncError("");
      }).catch((err: unknown) => {
        if (action !== "pause") started = false;
        if (mounted.current) setSyncError(err instanceof Error ? err.message : "Could not sync your timer.");
      });
    }
    function sync() {
      const active = document.visibilityState === "visible" && document.hasFocus();
      if (!active && !started) return;
      if (active) started = true;
      syncAction(active ? "start" : "pause");
    }
    sync();
    const heartbeat = window.setInterval(() => {
      if (document.visibilityState === "visible" && document.hasFocus()) {
        const action = started ? "ping" : "start";
        started = true;
        syncAction(action);
      }
    }, 4000);
    const ticker = window.setInterval(() => setClock(performance.now()), 250);
    window.addEventListener("focus", sync);
    window.addEventListener("blur", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      mounted.current = false;
      window.clearInterval(heartbeat);
      window.clearInterval(ticker);
      window.removeEventListener("focus", sync);
      window.removeEventListener("blur", sync);
      document.removeEventListener("visibilitychange", sync);
      if (started) void request({ action: "pause" }, true).catch((err: unknown) => console.error("Could not pause daily practice.", err));
    };
  }, [request]);

  const activeElapsed = view?.active ? Math.min(10_000, Math.max(0, clock - observed.current)) : 0;
  const remaining = Math.max(0, (view?.goalMs ?? 300_000) - (view?.elapsedMs ?? 0) - activeElapsed);
  const seconds = Math.ceil(remaining / 1000);
  const timer = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const question = feedback ? answeredQuestion.current : view?.current;

  async function submit(skip = false) {
    if (!question || saving || feedback || remaining <= 0) return;
    const answer: SubmittedAnswer | null = question.inputMode === "text"
      ? typed.trim() ? { text: typed } : null
      : selected ? { choiceId: selected as "a" | "b" | "c" | "d" } : null;
    if (!skip && !answer) return;
    prepareSound();
    setSaving(true);
    setError("");
    try {
      const response = await request(skip
        ? { action: "answer", question_id: question.id, skip: true }
        : { action: "answer", question_id: question.id, answer });
      if (response.result) {
        answeredQuestion.current = question;
        setFeedback(response.result);
        playSound(response.result.outcome === "correct" ? "correct" : response.result.outcome === "skipped" ? "skipped" : "incorrect");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your answer could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  async function leave() {
    setSaving(true);
    setError("");
    try {
      await request({ action: "pause" }, true);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pause your timer.");
      setSaving(false);
    }
  }

  if (!view && !syncError) return <main className="practice-stage tile-purple"><p>Starting your practice…</p></main>;
  if (!view) return <main className="practice-stage tile-purple"><p role="alert">{syncError}</p><Link className="button button-light" href="/">Back home</Link></main>;
  if (view.completed || remaining === 0) {
    return (
      <main className="practice-stage tile-purple summary-stage">
        <div className="summary-card">
          <p className="eyebrow">Daily practice</p>
          <h1>That&apos;s five minutes!</h1>
          <p>You answered {view.answered} question{view.answered === 1 ? "" : "s"} today.</p>
          <Link className="button button-light" href="/">Back home</Link>
        </div>
      </main>
    );
  }
  if (!question) return <main className="practice-stage tile-purple"><p role="alert">Your next question could not be loaded.</p><Link href="/">Back home</Link></main>;

  return (
    <main className={`practice-stage tile-${tileColor(question.tag, question.prompt.text ?? question.id)}${feedback ? " has-feedback" : ""}`}>
      <header className="practice-header">
        <button aria-label="Pause and go home" className="icon-button light" disabled={saving} onClick={() => void leave()} type="button"><CloseIcon /></button>
        <div className="practice-progress is-timer" role="progressbar" aria-label="Daily practice time" aria-valuemin={0} aria-valuemax={300} aria-valuenow={300 - seconds}>
          <span style={{ width: `${(1 - remaining / view.goalMs) * 100}%` }} />
        </div>
        <span className="practice-count">{timer}</span>
        <PronunciationSettingsMenu />
      </header>
      <section className="practice-prompt">
        <p className="practice-instruction">{question.prompt.instruction}</p>
        <h1 className="prompt-text prompt-long">
          {question.type === "sentence_completion" ? <>{question.prompt.before}<span className="sentence-blank">_____</span>{question.prompt.after}</> : question.prompt.text}
        </h1>
      </section>
      <section className="practice-answer" aria-label="Answer">
        {question.choices ? (
          <div className={question.type === "picture_choice" ? "choice-grid picture-grid" : "choice-grid"} role="radiogroup" aria-label="Choices">
            {question.choices.map((choice, index) => (
              <button aria-checked={selected === choice.id} className={`choice${feedback && choice.id === feedback.correctChoiceId ? " is-correct" : feedback && choice.id === selected ? " is-wrong" : selected === choice.id ? " is-selected" : ""}`}
                disabled={Boolean(feedback) || saving} key={choice.id} onClick={() => setSelected(choice.id)} role="radio" type="button">
                <span className="choice-key" aria-hidden="true">{index + 1}</span>
                {choice.imageUrl ? <span className="choice-picture"><img alt={choice.alt ?? choice.label} onError={() => setBadImageQuestion(question.id)} src={choice.imageUrl} /></span> : <span className="choice-label">{choice.label}</span>}
              </button>
            ))}
          </div>
        ) : (
          <div className="spell-type">
            <label className="sr-only" htmlFor="daily-spelling">Type the word</label>
            <input id="daily-spelling" className="spell-field" autoComplete="off" disabled={Boolean(feedback) || saving} maxLength={question.inputMaxLength ?? 200}
              onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void submit(); }} placeholder="Type the word" value={typed} />
          </div>
        )}
      </section>
      {badImageQuestion === question.id && <p className="practice-error" role="alert">A picture could not be loaded. You can skip this question.</p>}
      {error && <p className="practice-error" role="alert">{error}</p>}
      {syncError && <p className="practice-error" role="alert">{syncError}</p>}
      {!feedback ? (
        <footer className="practice-footer">
          <button className="button button-ghost" disabled={saving} onClick={() => void submit(true)} type="button">Skip</button>
          <button className="button button-light" disabled={saving || (!selected && !typed.trim())} onClick={() => void submit()} type="button">Check</button>
        </footer>
      ) : (
        <div className={`feedback-sheet is-${feedback.outcome}`} role="status">
          <div className="feedback-head"><span className="feedback-icon">{feedback.outcome === "correct" ? <CheckIcon size={26} /> : <CloseIcon size={26} />}</span><strong>{feedback.outcome === "correct" ? "Nice one!" : feedback.outcome === "skipped" ? "Skipped" : "Not quite"}</strong></div>
          {feedback.outcome !== "correct" && <p className="feedback-expected">Correct answer: <strong>{feedback.expected}</strong></p>}
          <p className="feedback-detail"><strong>{feedback.feedback.word}</strong> — {feedback.feedback.meaning}</p>
          <PronunciationControl key={question.id} word={feedback.feedback.word} autoPlay />
          <button className="button button-light feedback-continue" onClick={() => { setFeedback(null); setSelected(null); setTyped(""); }} type="button">Continue <ArrowRightIcon size={20} /></button>
        </div>
      )}
    </main>
  );
}
