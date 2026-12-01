"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeftIcon } from "@/components/icons";
import { useSoundEffects } from "@/components/sound-effects";
import type { WordRow } from "@/lib/words";
import { REVIEW_TIME_ZONE } from "@/lib/time";

type Props = { words: WordRow[] };

export function WordSlideshow({ words }: Props) {
  const [index, setIndex] = useState(0);
  const { playChime } = useSoundEffects();

  function showPrevious() {
    setIndex((current) => (current - 1 + words.length) % words.length);
  }

  function showNext() {
    setIndex((current) => (current + 1) % words.length);
  }

  useEffect(() => {
    if (!words.length) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        playChime();
        setIndex((current) => (current - 1 + words.length) % words.length);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        playChime();
        setIndex((current) => (current + 1) % words.length);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [playChime, words.length]);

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
    <div className="narrow-content word-slideshow">
      <div className="word-slideshow-toolbar">
        <Link className="back-link" href="/"><ArrowLeftIcon size={18} /> Back to words</Link>
        <div className="word-slideshow-controls">
          <span className="word-slideshow-count" aria-live="polite">{index + 1} of {words.length}</span>
          <button className="button button-secondary" onClick={showPrevious} type="button" aria-label="Previous word">
            Previous
          </button>
          <button className="button button-primary" onClick={showNext} type="button" aria-label="Next word">
            Next
          </button>
        </div>
      </div>

      <article className="card word-detail word-slideshow-card" key={word.id}>
        <div className="word-detail-heading">
          <div>
            {word.tag && <span className="word-tag">{word.tag}</span>}
            <h1>{word.word}</h1>
          </div>
          <Link className="button button-secondary word-detail-edit" href={`/words/${word.id}/edit`}>
            Edit word
          </Link>
        </div>

        {word.imageUrl && (
          <figure className="word-detail-image">
            <img src={word.imageUrl} alt={word.imageCaption || `Image for ${word.word}`} />
            {word.imageCaption && <figcaption>{word.imageCaption}</figcaption>}
          </figure>
        )}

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
      </article>
      <p className="word-slideshow-hint">Use the left and right arrow keys to browse.</p>
    </div>
  );
}
