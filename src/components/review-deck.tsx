"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckIcon } from "@/components/icons";
import { useSoundEffects } from "@/components/sound-effects";
import { PronunciationControl } from "@/components/pronunciation";
import { WordCard } from "@/components/word-card";
import { tileColor } from "@/lib/colors";
import type { WordRow } from "@/lib/words";

export function ReviewDeck({ words, dueCount }: { words: WordRow[]; dueCount: number }) {
  const { prepareSound, playSound } = useSoundEffects();
  const [remainingWords, setRemainingWords] = useState(words);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const current = remainingWords[0];

  async function review() {
    if (!current) return;
    prepareSound();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word_id: current.id, outcome: "got_it", next_review_at: current.nextReviewAt }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 409) setStale(true);
      if (!response.ok) throw new Error(result.error ?? "Review could not be saved.");
      playSound("correct");
      setRemainingWords((items) => items.slice(1));
      setRevealed(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Review could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  if (!current) {
    return (
      <div className="card empty-state celebrate">
        <span className="empty-icon">{words.length ? "🎉" : "🌿"}</span>
        <h2>{words.length && dueCount > words.length ? "Round complete!" : words.length ? "All done for now!" : "You're all caught up."}</h2>
        <p className="muted">
          {words.length && dueCount > words.length
            ? `${dueCount - words.length} more word${dueCount - words.length === 1 ? " was" : "s were"} due when this round started.`
            : words.length ? "Your reviews were saved." : "There are no words due for review. Check back later."}
        </p>
        <div className="button-row center">
          {words.length > 0 && dueCount > words.length && (
            <a className="button button-primary" href="/review">Review more words</a>
          )}
          <Link className="button button-primary" href="/practice">Play a practice round</Link>
          <Link className="button button-secondary" href="/">Back to words</Link>
        </div>
      </div>
    );
  }

  const done = words.length - remainingWords.length;
  const color = tileColor(current.tag, current.word);

  return (
    <div className="review-column">
      <div className="segment-bar" aria-label={`Card ${done + 1} of ${words.length}`} role="progressbar" aria-valuemin={0} aria-valuemax={words.length} aria-valuenow={done}>
        {words.map((word, index) => (
          <span className={index < done ? "is-done" : index === done ? "is-current" : ""} key={word.id} />
        ))}
      </div>
      {revealed ? (
        <article className="card word-detail word-slideshow-card" key={current.id}>
          <WordCard word={current} review />
        </article>
      ) : (
        <article className={`flash-card tile-${color}`}>
          <div className="flash-front">
            {current.tag && <span className="word-tag">{current.tag}</span>}
            <div className="review-word-row">
              <h2 className="review-word">{current.word}</h2>
              <PronunciationControl key={current.id} word={current.word} autoPlay compact />
            </div>
            <button className="button button-light" onClick={() => {
              playSound("reveal");
              setRevealed(true);
            }}>
              Tap to reveal
            </button>
          </div>
        </article>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      {stale && <a className="button button-secondary" href="/review">Reload reviews</a>}
      {revealed && (
        <div className="review-actions">
          <button className="button button-success" disabled={saving || stale} onClick={review}>
            <CheckIcon size={20} /> Got it
          </button>
        </div>
      )}
    </div>
  );
}
