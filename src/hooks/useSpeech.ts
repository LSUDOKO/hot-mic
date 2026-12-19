"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type SpeechAlternative = { transcript: string };
type SpeechResult = { isFinal: boolean; 0: SpeechAlternative; length: number };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean;
  start(): void; abort(): void;
  onstart: (() => void) | null;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;
function ctor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
export type SpeechStatus = "off" | "starting" | "listening" | "unsupported" | "blocked" | "error";

export function useSpeech(onFinal: (text: string) => void, lang?: string) {
  const [status, setStatus] = useState<SpeechStatus>("off");
  const [interim, setInterim] = useState("");
  const rec = useRef<Recognition | null>(null);
  const wanted = useRef(false);
  const restart = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finalRef = useRef(onFinal);
  useEffect(() => { finalRef.current = onFinal; }, [onFinal]);

  const release = useCallback(() => {
    wanted.current = false;
    if (restart.current) clearTimeout(restart.current);
    restart.current = null;
    const r = rec.current;
    rec.current = null;
    if (r) {
      r.onresult = r.onerror = r.onend = r.onstart = null;
      r.abort();
    }
  }, []);
  const stop = useCallback(() => { release(); setInterim(""); setStatus("off"); }, [release]);
  const start = useCallback(() => {
    if (wanted.current) return;
    const Ctor = ctor();
    if (!Ctor) { setStatus("unsupported"); return; }
    const r = new Ctor();
    rec.current = r;
    wanted.current = true;
    r.continuous = true; r.interimResults = true; r.lang = lang ?? navigator.language ?? "en-US";
    r.onstart = () => { if (wanted.current && rec.current === r) setStatus("listening"); };
    r.onresult = (e) => {
      if (!wanted.current || rec.current !== r) return;
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const text = res[0]?.transcript ?? "";
        if (res.isFinal) { if (text.trim()) finalRef.current(text.trim()); }
        else live += text;
      }
      setInterim(live.trim());
    };
    r.onerror = (e) => {
      if (!wanted.current || rec.current !== r || e.error === "no-speech") return;
      release(); setInterim("");
      setStatus(["not-allowed", "service-not-allowed"].includes(e.error) ? "blocked" : "error");
    };
    r.onend = () => {
      if (!wanted.current || rec.current !== r) return;
      setStatus("starting");
      restart.current = setTimeout(() => {
        if (!wanted.current || rec.current !== r) return;
        try { r.start(); } catch { release(); setStatus("error"); }
      }, 250);
    };
    setStatus("starting");
    try { r.start(); } catch { release(); setStatus("error"); }
  }, [lang, release]);
  useEffect(() => release, [release]);
  return { status, interim, start, stop };
}
