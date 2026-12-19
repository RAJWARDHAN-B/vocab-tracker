"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeftIcon, CheckIcon, CloseIcon } from "@/components/icons";
import { useSoundEffects } from "@/components/sound-effects";
import type { GreQuestionView } from "@/lib/gre";
import { GRE_LABELS, validGreAnswers } from "@/lib/gre-validation";

export function GrePlayer({ initialView }: { initialView: GreQuestionView }) {
  const { prepareSound, playSound } = useSoundEffects();
  const [view, setView] = useState(initialView);
  const [answers, setAnswers] = useState<string[][]>(() =>
    initialView.result?.answers ?? initialView.question.options.map(() => []),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const feedback = useRef<HTMLElement>(null);
  const { question, result } = view;
  const isSe = question.type === "se";
  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => { if (result) feedback.current?.focus(); }, [result]);

  function choose(blank: number, id: string) {
    setAnswers((previous) => previous.map((group, i) =>
      i !== blank ? group : !isSe ? [id] : group.includes(id) ? group.filter((v) => v !== id)
        : group.length < 2 ? [...group, id] : group,
    ));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || result || !validGreAnswers(question, answers)) return;
    prepareSound();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/gre/questions/${question.id}/answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      if (!response.ok) {
        const failure: { error?: string } = await response.json();
        throw new Error(failure.error ?? "Your answer could not be saved.");
      }
      const saved: GreQuestionView = await response.json();
      if (saved.result) playSound(saved.result.correct ? "correct" : "incorrect");
      setAnswers(saved.result?.answers ?? answers);
      setView(saved);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Your answer could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  function answerLabels(groups: string[][]) {
    return groups.map((group, i) => ({
      blank: i + 1,
      label: group.map((id) => `${id}. ${question.options[i].find((o) => o.id === id)?.text}`).join(" + "),
    }));
  }

  return (
    <main className={`gre-player tile-${isSe ? "purple" : "teal"}`}>
      <div className="gre-player-inner">
        <header className="gre-player-header">
          <Link className="button button-light" href={`/gre?type=${question.type}`}><ArrowLeftIcon size={18} /> Question bank</Link>
          <span className="practice-kind">GRE · {question.type.toUpperCase()}</span>
        </header>
        <section className="gre-prompt">
          <p className="eyebrow">{GRE_LABELS[question.type]}</p>
          <h1 ref={heading} tabIndex={-1}>{isSe ? "Two choices. One meaning." : "Complete the passage."}</h1>
          <p className="gre-instruction">{isSe
            ? "Select two choices that both complete the sentence and produce sentences alike in meaning."
            : "Select one choice for each blank. Every blank must be correct to earn credit."}</p>
          <div className="gre-passage" aria-label="Question passage">
            {question.passage.split(/(\{\{[1-3]\}\})/g).map((part, i) => {
              const match = /^\{\{([1-3])\}\}$/.exec(part);
              if (!match) return <span key={i}>{part}</span>;
              const blank = Number(match[1]) - 1;
              const selected = answers[blank];
              return <span className={`sentence-blank${selected.length ? " is-filled" : ""}`} key={i}>
                <span className="sr-only">Blank {blank + 1}: </span>
                {selected.length ? selected.map((id) => question.options[blank].find((o) => o.id === id)?.text).join(" / ") : `(${blank + 1}) _____`}
              </span>;
            })}
          </div>
        </section>
        <form onSubmit={submit}>
          <div className={`gre-answer-columns${isSe ? " gre-se-options" : ""}`}>
            {question.options.map((options, blank) => (
              <fieldset disabled={busy || !!result} key={blank}>
                <legend>{isSe ? `Choose two (${answers[blank].length}/2)` : `Blank (${blank + 1})`}</legend>
                <div className="gre-options">
                  {options.map((option) => {
                    const selected = answers[blank].includes(option.id);
                    const correct = !!result?.correct_answers[blank].includes(option.id);
                    const wrong = !!result && selected && !correct;
                    return (
                      <label className={`gre-option${selected ? " is-selected" : ""}${correct ? " is-correct" : ""}${wrong ? " is-wrong" : ""}`} key={option.id}>
                        <input
                          type={isSe ? "checkbox" : "radio"}
                          name={`blank-${blank}`}
                          checked={selected}
                          onChange={() => choose(blank, option.id)}
                          disabled={!result && isSe && !selected && answers[blank].length === 2}
                          value={option.id}
                        />
                        <span className="gre-option-id">{option.id}</span>
                        <span>{option.text}</span>
                        {correct && <span className="gre-option-mark"><CheckIcon size={18} /><span className="sr-only">Correct answer</span></span>}
                        {wrong && <span className="gre-option-mark"><CloseIcon size={18} /><span className="sr-only">Your answer, incorrect</span></span>}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ))}
          </div>
          {error && <p className="practice-error" role="alert">{error} <a href={`/gre/${question.id}`}>Reload saved question</a></p>}
          {!result && <div className="gre-submit">
            <p>{isSe ? "Both answers must be correct." : "No partial credit."} Your first submission is final.</p>
            <button className="button button-light button-lg" disabled={busy || !validGreAnswers(question, answers)} type="submit">{busy ? "Saving..." : "Check answer"}</button>
          </div>}
        </form>
        {result && (
          <section aria-labelledby="gre-feedback-heading" className={`card gre-feedback${result.correct ? " is-correct" : " is-incorrect"}`} ref={feedback} tabIndex={-1}>
            <p className="eyebrow">Answer saved</p>
            <h2 id="gre-feedback-heading">{result.correct ? "Correct. Nicely reasoned!" : "Not quite. Follow the clues."}</h2>
            <div className="gre-answer-review">
              <div><h3>Your answer</h3>{answerLabels(result.answers).map((a) => <p key={a.blank}>{!isSe && `(${a.blank}) `}{a.label}</p>)}</div>
              <div><h3>Correct answer</h3>{answerLabels(result.correct_answers).map((a) => <p key={a.blank}>{!isSe && `(${a.blank}) `}{a.label}</p>)}</div>
            </div>
            <h3>Explanation</h3>
            <p className="gre-explanation">{result.explanation}</p>
            <div className="button-row">
              {view.nextId ? <Link className="button button-primary" href={`/gre/${view.nextId}`}>Next {question.type.toUpperCase()} question</Link> : <p>You&apos;ve solved every available {question.type.toUpperCase()} question!</p>}
              <Link className="button button-secondary" href={`/gre?type=${question.type}`}>Back to GRE Practice</Link>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
