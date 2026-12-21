import Link from "next/link";
import { WordCardImage } from "@/components/word-card-image";
import { PronunciationControl } from "@/components/pronunciation";
import { REVIEW_TIME_ZONE } from "@/lib/time";
import type { WordRow } from "@/lib/words";

export function WordCard({ word, review = false, autoPlayPronunciation = false }: { word: WordRow; review?: boolean; autoPlayPronunciation?: boolean }) {
  const Heading = review ? "h2" : "h1";
  const SectionHeading = review ? "h3" : "h2";
  const nextReviewDate = new Date(word.nextReviewAt).toLocaleDateString("en-IN", {
    timeZone: REVIEW_TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className={`word-slideshow-layout${word.imageUrl ? " has-image" : ""}`}>
      {word.imageUrl && (
        <WordCardImage key={`${word.id}:${word.imageUrl}`} src={word.imageUrl} caption={word.imageCaption} word={word.word} />
      )}
      <div className="word-slideshow-content">
        <div className="word-slideshow-heading">
          <div className="word-slideshow-title">
            {word.tag && <span className="word-tag">{word.tag}</span>}
            <div className="word-slideshow-word">
              <Heading>{word.word}</Heading>
              <PronunciationControl key={word.word} word={word.word} autoPlay={autoPlayPronunciation} compact />
            </div>
          </div>
          {!review && <Link className="word-slideshow-edit" href={`/words/${word.id}/edit`}>Edit</Link>}
        </div>
        <div className="word-detail-section">
          <SectionHeading>Meaning</SectionHeading>
          <p>{word.meaning}</p>
        </div>
        <div className="word-detail-pair">
          <section className="word-detail-section">
            <SectionHeading>Synonyms</SectionHeading>
            {word.synonyms.length ? (
              <ul className="word-detail-list">{word.synonyms.map((item) => <li key={item}>{item}</li>)}</ul>
            ) : <p className="muted">None saved.</p>}
          </section>
          <section className="word-detail-section">
            <SectionHeading>Antonyms</SectionHeading>
            {word.antonyms.length ? (
              <ul className="word-detail-list">{word.antonyms.map((item) => <li key={item}>{item}</li>)}</ul>
            ) : <p className="muted">None saved.</p>}
          </section>
        </div>
        <div className="word-detail-section">
          <SectionHeading>Example</SectionHeading>
          <p>{word.example}</p>
        </div>
        <div className="word-detail-section">
          <SectionHeading>In a sentence</SectionHeading>
          <p>{word.inASentence}</p>
        </div>
        {!review && (
          <div className="word-detail-meta">
            <span>Next review: {nextReviewDate}</span>
            <span>Review interval: {word.reviewIntervalDays} day{word.reviewIntervalDays === 1 ? "" : "s"}</span>
          </div>
        )}
      </div>
    </div>
  );
}
