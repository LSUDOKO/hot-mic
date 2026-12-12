"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

export type WebcamState = "idle" | "live" | "denied" | "unavailable";

/** Mirrored, full-bleed webcam feed. Exposes the <video> for hand tracking. */
export const Webcam = forwardRef<HTMLVideoElement | null, { onState?: (s: WebcamState) => void }>(
  function Webcam({ onState }, ref) {
    const video = useRef<HTMLVideoElement>(null);
    const [state, setState] = useState<WebcamState>("idle");
    useImperativeHandle(ref, () => video.current as HTMLVideoElement, []);

    useEffect(() => {
      let stream: MediaStream | null = null;
      let cancelled = false;
      const set = (s: WebcamState) => {
        if (cancelled) return;
        setState(s);
        onState?.(s);
      };
      if (!navigator.mediaDevices?.getUserMedia) {
        set("unavailable");
        return;
      }
      navigator.mediaDevices
        .getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }, audio: false })
        .then((s) => {
          if (cancelled) {
            s.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = s;
          if (video.current) {
            video.current.srcObject = s;
            void video.current.play().catch(() => {});
          }
          set("live");
        })
        .catch((e: DOMException) => set(e?.name === "NotAllowedError" ? "denied" : "unavailable"));
      return () => {
        cancelled = true;
        stream?.getTracks().forEach((t) => t.stop());
      };
    }, [onState]);

    return (
      <div className="stage-cam">
        <video ref={video} className="stage-cam__video" playsInline muted aria-label="Your camera" />
        {state !== "live" ? (
          <div className="stage-cam__fallback">
            {state === "idle" && "Starting camera…"}
            {state === "denied" && "Camera blocked. Allow it in the address bar, then reload."}
            {state === "unavailable" && "No camera found. Cards still work."}
          </div>
        ) : null}
      </div>
    );
  },
);
