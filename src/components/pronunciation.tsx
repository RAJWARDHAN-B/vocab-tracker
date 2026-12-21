"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { lookupPronunciation, type Pronunciation, type PronunciationRecording } from "@/lib/pronunciation";
import { playPronunciation, stopPronunciation } from "@/lib/pronunciation-playback";
import { SoundOnIcon } from "@/components/icons";

const STORAGE_KEY = "fern-pronunciation-autoplay";

type Settings = {
  autoplay: boolean;
  ready: boolean;
  setAutoplay: (value: boolean) => void;
};

const PronunciationSettings = createContext<Settings | null>(null);

export function PronunciationProvider({ children }: { children: ReactNode }) {
  const [autoplay, setAutoplayState] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setAutoplayState(window.localStorage.getItem(STORAGE_KEY) !== "false");
    setReady(true);
  }, []);

  const setAutoplay = useCallback((value: boolean) => {
    window.localStorage.setItem(STORAGE_KEY, String(value));
    setAutoplayState(value);
  }, []);

  return <PronunciationSettings.Provider value={{ autoplay, ready, setAutoplay }}>{children}</PronunciationSettings.Provider>;
}

function usePronunciationSettings() {
  const settings = useContext(PronunciationSettings);
  if (!settings) throw new Error("PronunciationProvider is missing.");
  return settings;
}

export function PronunciationSettingsMenu() {
  const { autoplay, ready, setAutoplay } = usePronunciationSettings();
  return (
    <details className="pronunciation-settings">
      <summary className="icon-button" aria-label="Pronunciation settings" title="Pronunciation settings">⚙</summary>
      <div className="pronunciation-settings-panel">
        <strong>Pronunciation</strong>
        <label>
          <input checked={autoplay} disabled={!ready} onChange={(event) => setAutoplay(event.target.checked)} type="checkbox" />
          Play automatically
        </label>
        <span>Reviews, slideshows and practice feedback</span>
      </div>
    </details>
  );
}

type Lookup = { data: Pronunciation; error: boolean };

export function PronunciationControl({ word, autoPlay = false, compact = false }: { word: string; autoPlay?: boolean; compact?: boolean }) {
  const { autoplay, ready } = usePronunciationSettings();
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [playbackError, setPlaybackError] = useState("");
  const [played, setPlayed] = useState<{ recording: PronunciationRecording | null; failedRecordings: boolean } | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsDismissed, setDetailsDismissed] = useState(false);
  const owner = useRef(Symbol("pronunciation"));
  const container = useRef<HTMLDivElement>(null);
  const detailsId = useId();

  useEffect(() => {
    let active = true;
    void lookupPronunciation(word).then((data) => {
      if (active) setLookup({ data, error: false });
    }).catch((error: unknown) => {
      console.warn("Pronunciation lookup failed.", error);
      if (active) setLookup({ data: {}, error: true });
    });
    return () => { active = false; };
  }, [word]);

  const reportPlaybackError = useCallback((message: string) => setPlaybackError(message), []);

  const reportPlayback = useCallback((recording: PronunciationRecording | null, failedRecordings: boolean) => {
    setPlayed({ recording, failedRecordings });
  }, []);

  const play = useCallback(() => {
    if (!lookup) return;
    setPlaybackError("");
    setPlayed(null);
    playPronunciation(owner.current, word, lookup.data.recordings ?? [], reportPlaybackError, reportPlayback);
  }, [lookup, word, reportPlaybackError, reportPlayback]);

  useEffect(() => {
    if (!autoPlay || !ready || !autoplay || !lookup) return;
    play();
    const currentOwner = owner.current;
    return () => stopPronunciation(currentOwner);
  }, [autoPlay, autoplay, ready, lookup, play]);

  useEffect(() => {
    const currentOwner = owner.current;
    return () => stopPronunciation(currentOwner);
  }, []);

  useEffect(() => {
    if (!detailsOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setDetailsOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [detailsOpen]);

  useEffect(() => {
    if (!compact) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setDetailsOpen(false);
      setDetailsDismissed(true);
      if (container.current?.contains(document.activeElement)) container.current.querySelector("button")?.focus();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [compact]);

  const recording = played ? played.recording : lookup?.data.recordings?.[0];
  const status = playbackError || (played?.failedRecordings
    ? played.recording ? "Preferred recording unavailable; using another recording." : "Recordings unavailable; using device voice."
    : lookup?.error ? "Dictionary unavailable; using device voice." : "");
  const descriptionIds = [lookup?.data.phonetic ? `${detailsId}-phonetic` : "", status ? `${detailsId}-status` : ""].filter(Boolean).join(" ");
  const details = (
    <>
      {lookup && !recording && (
        <span className="pronunciation-note">
          {lookup.error ? "Dictionary unavailable; using device voice." : played?.failedRecordings ? "Recordings unavailable; using device voice." : "Using device voice; no recording found."}
        </span>
      )}
      {played?.recording && played.failedRecordings && (
        <span className="pronunciation-note">Preferred recording unavailable; using another recording.</span>
      )}
      {recording?.sourceUrl && (
        <span className="pronunciation-note">
          <a href={recording.sourceUrl} rel="noreferrer" target="_blank">Audio source</a>
          {recording.licenseUrl && recording.licenseName && <> · <a href={recording.licenseUrl} rel="noreferrer" target="_blank">{recording.licenseName}</a></>}
        </span>
      )}
      {lookup?.data.phonetic && lookup.data.phoneticSourceUrl && (
        <span className="pronunciation-note">
          <a href={lookup.data.phoneticSourceUrl} rel="noreferrer" target="_blank">Phonetic source</a>
          {lookup.data.phoneticLicenseUrl && lookup.data.phoneticLicenseName && <> · <a href={lookup.data.phoneticLicenseUrl} rel="noreferrer" target="_blank">{lookup.data.phoneticLicenseName}</a></>}
        </span>
      )}
      {playbackError && <span className="pronunciation-error" role={compact ? undefined : "status"}>{playbackError}</span>}
    </>
  );

  if (compact) {
    return (
      <div className="pronunciation pronunciation-compact" ref={container}
        onMouseEnter={() => setDetailsDismissed(false)}
        onFocusCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDetailsDismissed(false);
        }}>
        <button aria-describedby={descriptionIds || undefined} aria-label={`Listen to ${word}`} className={`pronunciation-button pronunciation-icon${status ? " has-notice" : ""}`} disabled={!lookup}
          onClick={play} type="button">
          <SoundOnIcon />
        </button>
        <button aria-controls={detailsId} aria-expanded={detailsOpen} aria-label={`Pronunciation details for ${word}`} className="pronunciation-info"
          onClick={() => { setDetailsDismissed(false); setDetailsOpen((open) => !open); }} type="button">i</button>
        <span className="sr-only" id={`${detailsId}-status`} role="status">{status}</span>
        <div className={`pronunciation-popover${detailsOpen ? " is-open" : ""}${detailsDismissed ? " is-dismissed" : ""}`} id={detailsId}>
          {!lookup && <span className="pronunciation-note">Loading pronunciation…</span>}
          {lookup?.data.phonetic && <span className="pronunciation-phonetic" id={`${detailsId}-phonetic`}>{lookup.data.phonetic}</span>}
          {details}
        </div>
      </div>
    );
  }

  return (
    <div className="pronunciation">
      <div className="pronunciation-row">
        <button aria-label={`Listen to ${word}`} className="pronunciation-button" disabled={!lookup} onClick={play} type="button">
          <span aria-hidden="true">🔊</span> Listen
        </button>
        {lookup?.data.phonetic && <span className="pronunciation-phonetic">{lookup.data.phonetic}</span>}
      </div>
      {details}
    </div>
  );
}
