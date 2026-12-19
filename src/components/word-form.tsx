"use client";

import { FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSoundEffects } from "@/components/sound-effects";
import { WORD_TAGS, type WordInput, type WordTag } from "@/lib/validation";

type InitialWord = {
  id: string;
  word: string;
  tag: WordTag | null;
  meaning: string;
  synonyms: string[];
  antonyms: string[];
  example: string;
  inASentence: string;
  imageUrl: string | null;
  imageCaption: string | null;
};

type Props = { initialWord?: InitialWord };

export function WordForm({ initialWord }: Props) {
  const router = useRouter();
  const { prepareSound, playSound } = useSoundEffects();
  const [word, setWord] = useState(initialWord?.word ?? "");
  const [tag, setTag] = useState<WordTag | "">(initialWord?.tag ?? "");
  const [meaning, setMeaning] = useState(initialWord?.meaning ?? "");
  const [synonyms, setSynonyms] = useState(initialWord?.synonyms.join(", ") ?? "");
  const [antonyms, setAntonyms] = useState(initialWord?.antonyms.join(", ") ?? "");
  const [example, setExample] = useState(initialWord?.example ?? "");
  const [inASentence, setInASentence] = useState(initialWord?.inASentence ?? "");
  const [imageUrl, setImageUrl] = useState(initialWord?.imageUrl ?? "");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [imageCaption, setImageCaption] = useState(initialWord?.imageCaption ?? "");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    prepareSound();
    setSubmitting(true);
    setError("");
    setFieldErrors({});
    try {
      let savedImageUrl = imageUrl || null;
      if (imageFile) {
        if (uploadedImageUrl) {
          savedImageUrl = uploadedImageUrl;
        } else {
          const upload = await fetch("/api/images", {
            method: "POST",
            headers: { "Content-Type": imageFile.type },
            body: imageFile,
          });
          const result = (await upload.json()) as { image_url?: string; error?: string };
          if (!upload.ok || !result.image_url) {
            setError(result.error ?? "The image could not be uploaded.");
            return;
          }
          savedImageUrl = result.image_url;
          setImageUrl(result.image_url);
          setUploadedImageUrl(result.image_url);
        }
      }
      const payload: WordInput = {
        word,
        tag: tag || null,
        meaning,
        synonyms: synonyms.split(",").map((item) => item.trim()).filter(Boolean),
        antonyms: antonyms.split(",").map((item) => item.trim()).filter(Boolean),
        example,
        in_a_sentence: inASentence,
        image_url: savedImageUrl,
        image_caption: imageCaption.trim() || null,
      };
      const response = await fetch(
        initialWord ? `/api/words/${initialWord.id}` : "/api/words/manual",
        {
          method: initialWord ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const result = (await response.json()) as {
        error?: string;
        details?: Array<{ field: string; message: string }>;
      };
      if (!response.ok) {
        setError(result.error ?? "The word could not be saved.");
        setFieldErrors(
          Object.fromEntries((result.details ?? []).map(({ field, message }) => [field, message])),
        );
        return;
      }
      playSound("saved");
      router.push(initialWord ? `/words/${initialWord.id}` : "/");
      router.refresh();
    } catch {
      setError("Could not reach the server. Your entries are still here; try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="form-stack word-form" onSubmit={submit}>
      <label>
        Word
        <input required maxLength={200} value={word} onChange={(event) => setWord(event.target.value)} />
        {fieldErrors.word && <span className="field-error">{fieldErrors.word}</span>}
      </label>
      <label>
        Type <span className="label-hint">optional</span>
        <select
          value={tag}
          onChange={(event) => setTag(event.target.value as WordTag | "")}
        >
          <option value="">None</option>
          {WORD_TAGS.map((option) => (
            <option key={option} value={option}>
              {option.charAt(0).toUpperCase() + option.slice(1)}
            </option>
          ))}
        </select>
        {fieldErrors.tag && <span className="field-error">{fieldErrors.tag}</span>}
      </label>
      <div>
        <label>
          Image <span className="label-hint">optional, JPEG, PNG or WebP, up to 4 MiB; publicly viewable</span>
          <input
            ref={imageInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={submitting}
            onChange={(event) => {
              setImageFile(event.target.files?.[0] ?? null);
              setUploadedImageUrl(null);
            }}
          />
        </label>
        {imageUrl && (
          <span className="image-selection">
            Image attached.{" "}
            <button type="button" className="text-button" disabled={submitting} onClick={() => {
              setImageUrl("");
              setImageFile(null);
              setUploadedImageUrl(null);
              if (imageInput.current) imageInput.current.value = "";
            }}>Remove image</button>
          </span>
        )}
        {fieldErrors.image_url && <span className="field-error">{fieldErrors.image_url}</span>}
      </div>
      <label>
        Image caption <span className="label-hint">optional</span>
        <input maxLength={500} value={imageCaption} onChange={(event) => setImageCaption(event.target.value)} />
        {fieldErrors.image_caption && <span className="field-error">{fieldErrors.image_caption}</span>}
      </label>
      <label className="word-form-wide">
        Meaning
        <textarea required maxLength={2000} rows={2} value={meaning} onChange={(event) => setMeaning(event.target.value)} />
        {fieldErrors.meaning && <span className="field-error">{fieldErrors.meaning}</span>}
      </label>
      <label>
        Synonyms <span className="label-hint">comma-separated</span>
        <input value={synonyms} onChange={(event) => setSynonyms(event.target.value)} />
        {fieldErrors.synonyms && <span className="field-error">{fieldErrors.synonyms}</span>}
      </label>
      <label>
        Antonyms <span className="label-hint">comma-separated</span>
        <input value={antonyms} onChange={(event) => setAntonyms(event.target.value)} />
        {fieldErrors.antonyms && <span className="field-error">{fieldErrors.antonyms}</span>}
      </label>
      <label>
        Example
        <textarea required maxLength={2000} rows={2} value={example} onChange={(event) => setExample(event.target.value)} />
        {fieldErrors.example && <span className="field-error">{fieldErrors.example}</span>}
      </label>
      <label>
        In a sentence
        <textarea required maxLength={2000} rows={2} value={inASentence} onChange={(event) => setInASentence(event.target.value)} />
        {fieldErrors.in_a_sentence && <span className="field-error">{fieldErrors.in_a_sentence}</span>}
      </label>
      {error && <p className="error-message word-form-wide" role="alert">{error}</p>}
      <div className="button-row word-form-wide">
        <button className="button button-primary" disabled={submitting}>
          {submitting ? "Saving..." : initialWord ? "Save changes" : "Add word"}
        </button>
        <button className="button button-quiet" type="button" onClick={() => router.back()}>
          Cancel
        </button>
      </div>
    </form>
  );
}
