"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type TouchEvent } from "react";
import { ArrowLeftIcon, ArrowRightIcon } from "@/components/icons";
import { useSoundEffects } from "@/components/sound-effects";
import { WordCard } from "@/components/word-card";
import type { WordRow } from "@/lib/words";

type Props = { words: WordRow[] };
type Direction = "next" | "previous";

export function WordSlideshow({ words }: Props) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<Direction | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const { playSound } = useSoundEffects();

  const navigate = useCallback((nextDirection: Direction) => {
    if (words.length < 2) return;
    playSound("turn");
    setDirection(nextDirection);
    setIndex((current) => (
      nextDirection === "next"
        ? (current + 1) % words.length
        : (current - 1 + words.length) % words.length
    ));
  }, [playSound, words.length]);

  useEffect(() => {
    if (!words.length) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        navigate("previous");
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        navigate("next");
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [navigate, words.length]);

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
        <WordCard word={word} autoPlayPronunciation />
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
