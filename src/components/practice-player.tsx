"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  BackspaceIcon,
  CheckIcon,
  CloseIcon,
} from "@/components/icons";
import { useSoundEffects } from "@/components/sound-effects";
import { PronunciationControl, PronunciationSettingsMenu } from "@/components/pronunciation";
import { tileColor } from "@/lib/colors";
import type { PublicQuestion, SubmittedAnswer } from "@/lib/practice-engine";
import type { PracticeAnswerResult, PracticeView } from "@/lib/practice";

type Phase = "question" | "feedback" | "summary";

const TYPE_LABELS: Record<PublicQuestion["type"], string> = {
  meaning_choice: "Meaning",
  word_choice: "Word match",
  spelling: "Spelling",
  sentence_completion: "Sentence",
  synonym_choice: "Synonym",
  antonym_choice: "Antonym",
  picture_choice: "Picture",
};

async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let result: T & { error?: string };
  try {
    result = (await response.json()) as T & { error?: string };
  } catch {
    throw new Error("The server sent an unexpected response.");
  }
  if (!response.ok) throw new Error(result.error ?? "Something went wrong.");
  return result;
}

export function PracticePlayer({ initialView }: { initialView: PracticeView }) {
  const { prepareSound, playSound } = useSoundEffects();
  const [view, setView] = useState(initialView);
  const [phase, setPhase] = useState<Phase>(
    initialView.session.status === "active" && initialView.current ? "question" : "summary",
  );
  const [result, setResult] = useState<PracticeAnswerResult | null>(null);
  const [nextView, setNextView] = useState<PracticeView | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [typing, setTyping] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmExit, setConfirmExit] = useState(false);
  const promptRef = useRef<HTMLHeadingElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);

  const question = view.current;
  const sessionId = view.session.id;

  const resetInputs = useCallback(() => {
    setSelected(null);
    setPicked([]);
    setTyped("");
    setTyping(false);
    setError("");
  }, []);

  useEffect(() => {
    if (phase === "question") promptRef.current?.focus();
    if (phase === "feedback") continueRef.current?.focus();
  }, [phase, question?.id]);

  const tileAnswer = question?.tiles
    ? picked.map((id) => question.tiles!.find((t) => t.id === id)?.value ?? "").join("")
    : "";
  const textMode = question?.inputMode === "text";
  const useTyping = textMode && (typing || !question?.tiles);
  const answer: SubmittedAnswer | null = !question
    ? null
    : textMode
      ? (useTyping ? typed : tileAnswer).trim()
        ? { text: useTyping ? typed : tileAnswer }
        : null
      : selected
        ? { choiceId: selected as "a" | "b" | "c" | "d" }
        : null;

  async function submit(skip = false) {
    if (!question || saving || phase !== "question") return;
    if (!skip && !answer) return;
    prepareSound();
    setSaving(true);
    setError("");
    try {
      const response = await postJson<PracticeView & { result: PracticeAnswerResult }>(
        `/api/practice/sessions/${sessionId}/answers`,
        skip ? { question_id: question.id, skip: true } : { question_id: question.id, answer },
      );
      playSound(response.result.outcome);
      setResult(response.result);
      setNextView(response);
      setPhase("feedback");
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? `${submitError.message} Your answer is still selected — try again.`
          : "Your answer could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  function advance() {
    if (!nextView) return;
    if (nextView.session.status === "completed") playSound("complete");
    setView(nextView);
    setNextView(null);
    setResult(null);
    resetInputs();
    setPhase(nextView.session.status === "active" && nextView.current ? "question" : "summary");
  }

  async function finish(action: "complete" | "abandon") {
    if (action === "complete") prepareSound();
    setSaving(true);
    setError("");
    try {
      const finished = await postJson<PracticeView>(`/api/practice/sessions/${sessionId}/finish`, { action });
      if (finished.session.status === "completed") playSound("complete");
      setView(finished);
      setConfirmExit(false);
      setPhase("summary");
    } catch (finishError) {
      setError(finishError instanceof Error ? finishError.message : "The round could not be finished.");
    } finally {
      setSaving(false);
    }
  }

  const replacing = useRef(false);
  const replaceQuestion = useCallback(async () => {
    if (!question || replacing.current) return;
    replacing.current = true;
    try {
      const replaced = await postJson<PracticeView>(
        `/api/practice/sessions/${sessionId}/questions/${question.id}/replace`,
      );
      setView(replaced);
      resetInputs();
    } catch {
      setError("A picture didn't load and the question couldn't be swapped. You can skip it.");
    } finally {
      replacing.current = false;
    }
  }, [question, resetInputs, sessionId]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const inField = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";
      if (confirmExit) return;
      if (phase === "feedback" && event.key === "Enter") {
        if (target?.closest("button, a, input, textarea, select, [contenteditable='true'], [role='button']")) return;
        event.preventDefault();
        advance();
        return;
      }
      if (phase !== "question" || !question || inField) return;
      if (question.choices && /^[1-4]$/.test(event.key)) {
        const choice = question.choices[Number(event.key) - 1];
        if (choice) setSelected(choice.id);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (phase === "summary") return <PracticeSummary view={view} />;
  if (!question) return null;

  const color = tileColor(question.tag, question.prompt.text ?? question.id);
  const answeredCount = view.session.answeredCount + (phase === "feedback" ? 1 : 0);
  const showResult = phase === "feedback" && result;

  return (
    <main className={`practice-stage tile-${color}${showResult ? " has-feedback" : ""}`}>
      <header className="practice-header">
        <button aria-label="Finish or exit round" className="icon-button light" onClick={() => setConfirmExit(true)} type="button">
          <CloseIcon />
        </button>
        <div
          aria-label={`${answeredCount} of ${view.session.plannedCount} answered`}
          aria-valuemax={view.session.plannedCount}
          aria-valuemin={0}
          aria-valuenow={answeredCount}
          className="practice-progress"
          role="progressbar"
        >
          <span style={{ width: `${(answeredCount / view.session.plannedCount) * 100}%` }} />
        </div>
        <span className="practice-count">{answeredCount}/{view.session.plannedCount}</span>
        <PronunciationSettingsMenu />
      </header>

      <section className="practice-prompt">
        <span className="practice-kind">
          {TYPE_LABELS[question.type]}
          {question.tag && <span className="word-tag">{question.tag}</span>}
        </span>
        <p className="practice-instruction">{question.prompt.instruction}</p>
        <h1 className={question.type === "word_choice" || question.type === "spelling" ? "prompt-text prompt-long" : "prompt-text"} ref={promptRef} tabIndex={-1}>
          {question.type === "sentence_completion" ? (
            <SentencePrompt
              before={question.prompt.before ?? ""}
              after={question.prompt.after ?? ""}
              filled={
                showResult
                  ? question.choices?.find((c) => c.id === result.correctChoiceId)?.label
                  : question.choices?.find((c) => c.id === selected)?.label
              }
            />
          ) : (
            question.prompt.text
          )}
        </h1>
      </section>

      <section className="practice-answer" aria-label="Answer">
        {question.choices && (
          <div className={question.type === "picture_choice" ? "choice-grid picture-grid" : "choice-grid"} role="radiogroup" aria-label="Choices">
            {question.choices.map((choice, index) => {
              const isCorrect = showResult && choice.id === result.correctChoiceId;
              const isWrong = showResult && choice.id === selected && !isCorrect;
              const state = isCorrect ? " is-correct" : isWrong ? " is-wrong" : selected === choice.id ? " is-selected" : "";
              return (
                <button
                  aria-checked={selected === choice.id}
                  className={`choice${state}`}
                  disabled={phase !== "question" || saving}
                  key={choice.id}
                  onClick={() => setSelected(choice.id)}
                  role="radio"
                  type="button"
                >
                  <span className="choice-key" aria-hidden="true">{index + 1}</span>
                  {choice.imageUrl ? (
                    <span className="choice-picture">
                      <img alt={choice.alt ?? choice.label} onError={() => {
                        if (phase === "question") void replaceQuestion();
                      }} src={choice.imageUrl} />
                    </span>
                  ) : (
                    <span className="choice-label">{choice.label}</span>
                  )}
                  {isCorrect && <span className="choice-badge"><CheckIcon size={18} /><span className="sr-only">Correct answer</span></span>}
                  {isWrong && <span className="choice-badge"><CloseIcon size={18} /><span className="sr-only">Your answer, incorrect</span></span>}
                </button>
              );
            })}
          </div>
        )}

        {textMode && (
          <SpellingInput
            disabled={phase !== "question" || saving}
            maxLength={question.inputMaxLength ?? 200}
            onPick={(id) => setPicked((items) => [...items, id])}
            onRemove={(index) => setPicked((items) => items.filter((_, i) => i !== index))}
            onSubmit={() => void submit()}
            onToggleTyping={() => setTyping((value) => !value)}
            onType={setTyped}
            picked={picked}
            tiles={question.tiles}
            typed={typed}
            typing={useTyping}
          />
        )}
      </section>

      {error && <p className="practice-error" role="alert">{error}</p>}

      {phase === "question" && (
        <footer className="practice-footer">
          <button className="button button-ghost" disabled={saving} onClick={() => void submit(true)} type="button">
            Skip
          </button>
          <button className="button button-light" disabled={!answer || saving} onClick={() => void submit()} type="button">
            {saving ? "Checking…" : "Check"}
          </button>
        </footer>
      )}

      {showResult && (
        <div className={`feedback-sheet is-${result.outcome}`} role="status" aria-live="assertive">
          <div className="feedback-head">
            <span className="feedback-icon">
              {result.outcome === "correct" ? <CheckIcon size={26} /> : result.outcome === "skipped" ? <ArrowRightIcon size={26} /> : <CloseIcon size={26} />}
            </span>
            <strong>
              {result.outcome === "correct" ? "Nice one!" : result.outcome === "skipped" ? "Skipped" : "Not quite"}
            </strong>
          </div>
          {result.outcome !== "correct" && (
            <p className="feedback-expected">
              Correct answer: <strong>{result.expected}</strong>
            </p>
          )}
          <p className="feedback-detail">
            <strong>{result.feedback.word}</strong>
            {result.feedback.tag && <em> ({result.feedback.tag})</em>} — {result.feedback.meaning}
          </p>
          <PronunciationControl key={question.id} word={result.feedback.word} autoPlay />
          {result.feedback.sentence && <p className="feedback-detail">“{result.feedback.sentence}”</p>}
          <button className="button button-light feedback-continue" onClick={advance} ref={continueRef} type="button">
            {nextView?.current ? "Continue" : "See results"} <ArrowRightIcon size={20} />
          </button>
        </div>
      )}

      {confirmExit && (
        <div className="modal-backdrop" onClick={() => setConfirmExit(false)}>
          <div aria-labelledby="exit-title" aria-modal="true" className="modal" onClick={(event) => event.stopPropagation()} role="dialog">
            <h2 id="exit-title">Leave this round?</h2>
            <p className="muted">
              Finish now to see your results, or abandon the round. You can also leave and resume later.
            </p>
            <div className="modal-actions">
              <button autoFocus className="button button-primary" disabled={saving} onClick={() => setConfirmExit(false)} type="button">
                Keep going
              </button>
              <button className="button button-secondary" disabled={saving} onClick={() => void finish("complete")} type="button">
                Finish & see results
              </button>
              <Link className="button button-secondary" href="/">Leave, resume later</Link>
              <button className="button button-danger" disabled={saving} onClick={() => void finish("abandon")} type="button">
                Abandon round
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function SentencePrompt({ before, after, filled }: { before: string; after: string; filled?: string }) {
  return (
    <>
      {before}
      <span className={`sentence-blank${filled ? " is-filled" : ""}`}>
        {filled ?? <span className="sr-only">blank</span>}
      </span>
      {after}
    </>
  );
}

type SpellingProps = {
  tiles?: { id: string; value: string }[];
  picked: string[];
  typed: string;
  typing: boolean;
  disabled: boolean;
  maxLength: number;
  onPick: (id: string) => void;
  onRemove: (index: number) => void;
  onType: (value: string) => void;
  onToggleTyping: () => void;
  onSubmit: () => void;
};

function SpellingInput({ tiles, picked, typed, typing, disabled, maxLength, onPick, onRemove, onType, onToggleTyping, onSubmit }: SpellingProps) {
  if (typing || !tiles) {
    return (
      <div className="spell-type">
        <label className="sr-only" htmlFor="spell-input">Type the word</label>
        <input
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          autoFocus
          className="spell-field"
          disabled={disabled}
          id="spell-input"
          maxLength={maxLength}
          onChange={(event) => onType(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onSubmit();
            }
          }}
          placeholder="Type the word"
          spellCheck={false}
          value={typed}
        />
        {tiles && (
          <button className="text-button light" disabled={disabled} onClick={onToggleTyping} type="button">
            Use letter tiles instead
          </button>
        )}
      </div>
    );
  }
  const used = new Set(picked);
  return (
    <div className="spell-tiles">
      <div className="spell-slots" aria-label="Your spelling" role="group">
        {tiles.map((_, index) => {
          const id = picked[index];
          const tile = id ? tiles.find((t) => t.id === id) : null;
          return tile ? (
            <button
              aria-label={`Remove ${tile.value}`}
              className="slot is-filled"
              disabled={disabled}
              key={index}
              onClick={() => onRemove(index)}
              type="button"
            >
              {tile.value}
            </button>
          ) : (
            <span className="slot" key={index} aria-hidden="true" />
          );
        })}
      </div>
      <div className="tile-pool" aria-label="Letter tiles" role="group">
        {tiles.map((tile) => (
          <button
            aria-label={`Letter ${tile.value}`}
            className="letter-tile"
            disabled={disabled || used.has(tile.id)}
            key={tile.id}
            onClick={() => onPick(tile.id)}
            type="button"
          >
            {tile.value}
          </button>
        ))}
        <button
          aria-label="Remove last letter"
          className="letter-tile tile-action"
          disabled={disabled || !picked.length}
          onClick={() => onRemove(picked.length - 1)}
          type="button"
        >
          <BackspaceIcon size={20} />
        </button>
      </div>
      <button className="text-button light" disabled={disabled} onClick={onToggleTyping} type="button">
        Type with keyboard instead
      </button>
    </div>
  );
}

function PracticeSummary({ view }: { view: PracticeView }) {
  const { summary, session } = view;
  const status =
    session.status === "abandoned"
      ? "Round abandoned"
      : summary.unanswered > 0
        ? "Finished early"
        : "Round complete!";
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const accuracy = summary.accuracy ?? 0;
  return (
    <main className="practice-stage tile-purple summary-stage">
      <div className="summary-card">
        {session.status === "completed" && summary.unanswered === 0 && <div className="confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <span key={i} />)}</div>}
        <p className="eyebrow">{status}</p>
        <div className="timer-ring summary-ring" role="img" aria-label={summary.accuracy === null ? "No graded answers" : `${summary.accuracy}% accuracy`}>
          <svg viewBox="0 0 120 120" width="100%" height="100%">
            <circle className="ring-track" cx="60" cy="60" r={radius} />
            <circle
              className="ring-fill"
              cx="60"
              cy="60"
              r={radius}
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - accuracy / 100)}
            />
          </svg>
          <div className="timer-display">{summary.accuracy === null ? "—" : `${summary.accuracy}%`}</div>
        </div>
        <h1>{summary.accuracy === null ? "No graded answers" : summary.accuracy >= 80 ? "Brilliant work!" : summary.accuracy >= 50 ? "Good progress!" : "Keep practicing!"}</h1>
        <dl className="summary-stats">
          <div className="is-correct"><dt>Correct</dt><dd>{summary.correct}</dd></div>
          <div className="is-wrong"><dt>Incorrect</dt><dd>{summary.incorrect}</dd></div>
          <div><dt>Skipped</dt><dd>{summary.skipped}</dd></div>
          {summary.unanswered > 0 && <div><dt>Unanswered</dt><dd>{summary.unanswered}</dd></div>}
        </dl>
        <div className="button-row center">
          <Link className="button button-light" href="/practice">Play again</Link>
          <Link className="button button-ghost" href="/">Back home</Link>
        </div>
      </div>
    </main>
  );
}
