"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type TouchEvent } from "react";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/icons";
import { useSoundEffects } from "@/components/sound-effects";
import type { WordRow } from "@/lib/words";
import { REVIEW_TIME_ZONE } from "@/lib/time";

type Props = { words: WordRow[] };
type Direction = "next" | "previous";

export function WordSlideshow({ words }: Props) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<Direction | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const { playChime } = useSoundEffects();

  const navigate = useCallback((nextDirection: Direction) => {
    if (!words.length) return;
    setDirection(nextDirection);
    setIndex((current) => (
      nextDirection === "next"
        ? (current + 1) % words.length
        : (current - 1 + words.length) % words.length
    ));
  }, [words.length]);

  useEffect(() => {
    if (!words.length) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        playChime();
        navigate("previous");
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        playChime();
        navigate("next");
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigate, playChime, words.length]);

  function handleTouchStart(event: TouchEvent<HTMLElement>) {
    const touch = event.changedTouches[0];
    if (touch) touchStart.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(event: TouchEvent<HTMLElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;

    const horizontalDistance = touch.clientX - start.x;
    const verticalDistance = touch.clientY - start.y;
    if (Math.abs(horizontalDistance) < 55 || Math.abs(horizontalDistance) <= Math.abs(verticalDistance)) return;

    event.preventDefault();
    const nextDirection = horizontalDistance > 0 ? "next" : "previous";
    playChime();
    navigate(nextDirection);
  }

  if (!words.length) {
    return (
      <div className="narrow-content">
        <Link className="back-link" href="/"><ArrowLeftIcon size={18} /> Back to words</Link>
        <section className="card empty-state word-slideshow-empty">
          <h1>No words to show yet</h1>
          <p className="muted">Add a word to start your slideshow.</p>
          <Link className="button button-primary" href="/words/new">Add a word</Link>
        </section>
      </div>
    );
  }

  const word = words[index];
  const nextReviewDate = new Date(word.nextReviewAt).toLocaleDateString("en-IN", {
    timeZone: REVIEW_TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="word-slideshow">
      <div className="word-slideshow-toolbar">
        <Link className="back-link" href="/"><ArrowLeftIcon size={18} /> Back to words</Link>
      </div>

      <article
        className={`card word-detail word-slideshow-card${direction ? ` slide-${direction}` : ""}`}
        key={word.id}
        onTouchEnd={handleTouchEnd}
        onTouchStart={handleTouchStart}
      >
        <div className={`word-slideshow-layout${word.imageUrl ? " has-image" : ""}`}>
          {word.imageUrl && (
            <figure className={`word-detail-image word-slideshow-image${word.imageCaption ? " has-caption" : ""}`}>
              <img src={word.imageUrl} alt={word.imageCaption || `Image for ${word.word}`} />
              {word.imageCaption && <figcaption>{word.imageCaption}</figcaption>}
            </figure>
          )}

          <div className="word-slideshow-content">
            <div className="word-slideshow-heading">
              <div>
                {word.tag && <span className="word-tag">{word.tag}</span>}
                <h1>{word.word}</h1>
              </div>
              <Link className="word-slideshow-edit" href={`/words/${word.id}/edit`}>Edit</Link>
            </div>

            <div className="word-detail-section">
              <h2>Meaning</h2>
              <p>{word.meaning}</p>
            </div>
            <div className="word-detail-pair">
              <section className="word-detail-section">
                <h2>Synonyms</h2>
                {word.synonyms.length ? (
                  <ul className="word-detail-list">{word.synonyms.map((item) => <li key={item}>{item}</li>)}</ul>
                ) : <p className="muted">None saved.</p>}
              </section>
              <section className="word-detail-section">
                <h2>Antonyms</h2>
                {word.antonyms.length ? (
                  <ul className="word-detail-list">{word.antonyms.map((item) => <li key={item}>{item}</li>)}</ul>
                ) : <p className="muted">None saved.</p>}
              </section>
            </div>
            <div className="word-detail-section">
              <h2>Example</h2>
              <p>{word.example}</p>
            </div>
            <div className="word-detail-section">
              <h2>In a sentence</h2>
              <p>{word.inASentence}</p>
            </div>
            <div className="word-detail-meta">
              <span>Next review: {nextReviewDate}</span>
              <span>Review interval: {word.reviewIntervalDays} day{word.reviewIntervalDays === 1 ? "" : "s"}</span>
            </div>
          </div>
        </div>
      </article>
      <div className="word-slideshow-navigation" aria-label="Slideshow navigation">
        <button className="word-slideshow-nav" onClick={() => navigate("previous")} type="button">
          <ArrowLeftIcon size={18} /> Previous
        </button>
        <span className="word-slideshow-count" aria-live="polite">{index + 1} of {words.length}</span>
        <button className="word-slideshow-nav" onClick={() => navigate("next")} type="button">
          Next <ArrowRightIcon size={18} />
        </button>
      </div>
      <p className="word-slideshow-hint">Swipe right to go forward, left to go back, or use the arrow keys.</p>
    </div>
  );
}
