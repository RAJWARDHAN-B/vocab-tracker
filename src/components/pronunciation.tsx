"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { lookupPronunciation, type Pronunciation } from "@/lib/pronunciation";
import { playPronunciation, stopPronunciation } from "@/lib/pronunciation-playback";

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

export function PronunciationControl({ word, autoPlay = false }: { word: string; autoPlay?: boolean }) {
  const { autoplay, ready } = usePronunciationSettings();
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [playbackError, setPlaybackError] = useState("");
  const owner = useRef(Symbol("pronunciation"));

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

  const play = useCallback(() => {
    if (!lookup) return;
    setPlaybackError("");
    playPronunciation(owner.current, word, lookup.data.audio, setPlaybackError);
  }, [lookup, word]);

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

  return (
    <div className="pronunciation">
      <div className="pronunciation-row">
        <button aria-label={`Listen to ${word}`} className="pronunciation-button" disabled={!lookup} onClick={play} type="button">
          <span aria-hidden="true">🔊</span> Listen
        </button>
        {lookup?.data.phonetic && <span className="pronunciation-phonetic">{lookup.data.phonetic}</span>}
      </div>
      {lookup && !lookup.data.audio && (
        <span className="pronunciation-note">{lookup.error ? "Dictionary unavailable; using device voice." : "Using device voice; no recording found."}</span>
      )}
      {lookup?.data.sourceUrl && (
        <span className="pronunciation-note">
          <a href={lookup.data.sourceUrl} rel="noreferrer" target="_blank">Audio source</a>
          {lookup.data.licenseUrl && lookup.data.licenseName && <> · <a href={lookup.data.licenseUrl} rel="noreferrer" target="_blank">{lookup.data.licenseName}</a></>}
        </span>
      )}
      {lookup?.data.phonetic && lookup.data.phoneticSourceUrl && (
        <span className="pronunciation-note">
          <a href={lookup.data.phoneticSourceUrl} rel="noreferrer" target="_blank">Phonetic source</a>
          {lookup.data.phoneticLicenseUrl && lookup.data.phoneticLicenseName && <> · <a href={lookup.data.phoneticLicenseUrl} rel="noreferrer" target="_blank">{lookup.data.phoneticLicenseName}</a></>}
        </span>
      )}
      {playbackError && <span className="pronunciation-error" role="status">{playbackError}</span>}
    </div>
  );
}
