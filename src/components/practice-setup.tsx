"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { tileColor } from "@/lib/colors";
import { WORD_TAGS, type WordTag } from "@/lib/validation";

type Preview = { available: number; planned: number; total: number };

export function PracticeSetup() {
  const router = useRouter();
  const [tag, setTag] = useState<WordTag | "">("");
  const [dueFirst, setDueFirst] = useState(true);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    const params = new URLSearchParams();
    if (tag) params.set("tag", tag);
    if (dueFirst) params.set("due_first", "1");
    fetch(`/api/practice/preview?${params}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const result = (await response.json()) as Preview & { error?: string };
        if (!response.ok) throw new Error(result.error ?? "Could not check your words.");
        setPreview(result);
        setError("");
      })
      .catch((loadError: unknown) => {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : "Could not check your words.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [tag, dueFirst]);

  async function start() {
    setStarting(true);
    setError("");
    setActiveId(null);
    try {
      const response = await fetch("/api/practice/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag: tag || null, due_first: dueFirst }),
      });
      const result = (await response.json()) as {
        error?: string;
        active_session_id?: string;
        session?: { id: string };
      };
      if (response.status === 409 && result.active_session_id) {
        setActiveId(result.active_session_id);
        throw new Error(result.error ?? "Another round is already in progress.");
      }
      if (!response.ok || !result.session) throw new Error(result.error ?? "The round could not be started.");
      router.push(`/practice/${result.session.id}`);
    } catch (startError) {
      setError(startError instanceof Error ? startError.message : "The round could not be started.");
      setStarting(false);
    }
  }

  const planned = preview?.planned ?? 0;

  return (
    <section className="card setup-card" aria-labelledby="setup-heading">
      <h2 id="setup-heading">Choose your words</h2>
      <div className="chip-row wrap" role="radiogroup" aria-label="Word type">
        <button
          aria-checked={tag === ""}
          className={`chip${tag === "" ? " is-active" : ""}`}
          onClick={() => setTag("")}
          role="radio"
          type="button"
        >
          All words
        </button>
        {WORD_TAGS.map((option) => (
          <button
            aria-checked={tag === option}
            className={`chip chip-${tileColor(option, option)}${tag === option ? " is-active" : ""}`}
            key={option}
            onClick={() => setTag(option)}
            role="radio"
            type="button"
          >
            {option}
          </button>
        ))}
      </div>
      <label className="toggle">
        <input checked={dueFirst} onChange={(event) => setDueFirst(event.target.checked)} type="checkbox" />
        <span className="toggle-track" aria-hidden="true"><span /></span>
        <span>Put words due for review first</span>
      </label>
      <p className="setup-count" aria-live="polite">
        {loading && !preview
          ? "Checking your words…"
          : planned === 0
            ? tag
              ? `No ${tag}s yet. Choose another type or add more words.`
              : "Add a few words to your collection to start practicing."
            : `${planned} question${planned === 1 ? "" : "s"} ready${planned < 10 ? ` — that's every ${tag || "word"} you have` : ""}.`}
      </p>
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="button-row">
        {activeId ? (
          <Link className="button button-primary button-lg" href={`/practice/${activeId}`}>Resume that round</Link>
        ) : (
          <button className="button button-primary button-lg" disabled={starting || loading || planned === 0} onClick={start}>
            {starting ? "Starting…" : "Start round"}
          </button>
        )}
        {planned === 0 && !loading && <Link className="button button-secondary" href="/words/new">Add a word</Link>}
      </div>
    </section>
  );
}

export function AbandonPracticeButton({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function abandon() {
    if (!window.confirm("Abandon this round? Answers so far are kept, but it won't count as completed.")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/practice/sessions/${sessionId}/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "abandon" }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        throw new Error(result.error ?? "The round could not be abandoned.");
      }
      router.refresh();
    } catch (abandonError) {
      setError(abandonError instanceof Error ? abandonError.message : "The round could not be abandoned.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="button button-secondary" disabled={busy} onClick={abandon} type="button">
        {busy ? "Abandoning…" : "Abandon and start new"}
      </button>
      {error && <p className="error-message" role="alert">{error}</p>}
    </>
  );
}
