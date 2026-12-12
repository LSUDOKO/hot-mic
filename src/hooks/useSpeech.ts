"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* Minimal typings for the Web Speech API (not in lib.dom for every TS target). */
type SpeechAlternative = { transcript: string };
type SpeechResult = { isFinal: boolean; 0: SpeechAlternative; length: number };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type SpeechErrorEvent = { error: string };
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type SpeechStatus = "off" | "listening" | "unsupported" | "blocked" | "error";

/**
 * Continuous speech recognition. Calls onFinal with each finished utterance
 * and keeps the interim text for live captions. Restarts itself when the
 * browser ends a session, as long as listening is on.
 */
export function useSpeech(onFinal: (text: string) => void, lang?: string) {
  const [status, setStatus] = useState<SpeechStatus>("off");
  const [interim, setInterim] = useState("");
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);
  const finalRef = useRef(onFinal);
  useEffect(() => {
    finalRef.current = onFinal;
  }, [onFinal]);

  const stop = useCallback(() => {
    wanted.current = false;
    rec.current?.stop();
    setInterim("");
    setStatus((s) => (s === "listening" ? "off" : s));
  }, []);

  const start = useCallback(() => {
    const Ctor = ctor();
    if (!Ctor) {
      setStatus("unsupported");
      return;
    }
    wanted.current = true;
    if (!rec.current) {
      const r = new Ctor();
      r.continuous = true;
      r.interimResults = true;
      r.lang = lang ?? navigator.language ?? "en-US";
      r.onresult = (e) => {
        let live = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          const text = res[0]?.transcript ?? "";
          if (res.isFinal) {
            if (text.trim()) finalRef.current(text.trim());
          } else {
            live += text;
          }
        }
        setInterim(live.trim());
      };
      r.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          wanted.current = false;
          setStatus("blocked");
        } else if (e.error !== "no-speech" && e.error !== "aborted") {
          setStatus("error");
        }
      };
      r.onend = () => {
        if (wanted.current) {
          try {
            r.start();
          } catch {
            /* already starting */
          }
        }
      };
      rec.current = r;
    }
    try {
      rec.current.start();
    } catch {
      /* already running */
    }
    setStatus("listening");
  }, [lang]);

  useEffect(() => () => rec.current?.abort(), []);

  return { status, interim, start, stop };
}
