"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckIcon, CloseIcon } from "@/components/icons";
import { useSoundEffects } from "@/components/sound-effects";
import { tileColor } from "@/lib/colors";

type ReviewWord = {
  id: string;
  word: string;
  tag: string | null;
  meaning: string;
  synonyms: string[];
  antonyms: string[];
  example: string;
  inASentence: string;
  imageUrl: string | null;
  imageCaption: string | null;
  nextReviewAt: string;
};

export function ReviewDeck({ words, dueCount }: { words: ReviewWord[]; dueCount: number }) {
  const { prepareSound, playSound } = useSoundEffects();
  const [remainingWords, setRemainingWords] = useState(words);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState(false);
  const current = remainingWords[0];

  async function review(outcome: "again" | "got_it") {
    if (!current) return;
    prepareSound();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word_id: current.id, outcome, next_review_at: current.nextReviewAt }),
      });
      const result = (await response.json()) as { error?: string };
      if (response.status === 409) setStale(true);
      if (!response.ok) throw new Error(result.error ?? "Review could not be saved.");
      playSound(outcome === "got_it" ? "correct" : "saved");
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
      <article className={`flash-card tile-${color}${revealed ? " is-revealed" : ""}`}>
        <div className="flash-front">
          {current.tag && <span className="word-tag">{current.tag}</span>}
          <h2 className="review-word">{current.word}</h2>
          {!revealed && (
            <button className="button button-light reveal-button" onClick={() => {
              playSound("reveal");
              setRevealed(true);
            }}>
              Tap to reveal
            </button>
          )}
        </div>
        {revealed && (
          <div className="answer-sheet">
            <section><h3>Meaning</h3><p className="answer-meaning">{current.meaning}</p></section>
            <div className="two-columns">
              <section><h3>Example</h3><p>{current.example}</p></section>
              <section><h3>In a sentence</h3><p>{current.inASentence}</p></section>
            </div>
            <div className="two-columns">
              <section><h3>Synonyms</h3><p>{current.synonyms.length ? current.synonyms.join(", ") : "—"}</p></section>
              <section><h3>Antonyms</h3><p>{current.antonyms.length ? current.antonyms.join(", ") : "—"}</p></section>
            </div>
            {current.imageUrl && <ReviewImage src={current.imageUrl} caption={current.imageCaption} />}
          </div>
        )}
      </article>
      {error && <p className="error-message" role="alert">{error}</p>}
      {stale && <a className="button button-secondary" href="/review">Reload reviews</a>}
      {revealed && (
        <div className="review-actions">
          <button className="button button-again" disabled={saving || stale} onClick={() => review("again")}>
            <CloseIcon size={20} /> Again <span>Review in 1 day</span>
          </button>
          <button className="button button-success" disabled={saving || stale} onClick={() => review("got_it")}>
            <CheckIcon size={20} /> Got it <span>Schedule next review</span>
          </button>
        </div>
      )}
    </div>
  );
}

function ReviewImage({ src, caption }: { src: string; caption: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="word-image">
      {failed ? (
        <div className="image-fallback">Image unavailable</div>
      ) : (
        <img src={src} alt={caption || "Vocabulary illustration"} onError={() => setFailed(true)} />
      )}
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
