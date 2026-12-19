"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

export type WebcamState = "idle" | "starting" | "live" | "denied" | "unavailable";

type Props = { onState?: (state: WebcamState) => void };

/** An opt-in, local camera preview. No microphone track is requested. */
export const Webcam = forwardRef<HTMLVideoElement | null, Props>(function Webcam({ onState }, ref) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const request = useRef(0);
  const notify = useRef(onState);
  const [state, setState] = useState<WebcamState>("idle");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState("");
  const [mirrored, setMirrored] = useState(true);

  useImperativeHandle(ref, () => video.current as HTMLVideoElement, []);
  useEffect(() => { notify.current = onState; }, [onState]);
  useEffect(() => () => {
    request.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }, []);

  function report(next: WebcamState) {
    setState(next);
    notify.current?.(next);
  }

  function stop() {
    request.current += 1;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    report("idle");
  }

  async function start(selected = device) {
    const current = ++request.current;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    report("starting");
    if (!navigator.mediaDevices?.getUserMedia) {
      report("unavailable");
      return;
    }
    try {
      const next = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 }, height: { ideal: 720 },
          ...(selected ? { deviceId: { exact: selected } } : { facingMode: "user" }),
        },
        audio: false,
      });
      if (current !== request.current) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = next;
      if (video.current) {
        video.current.srcObject = next;
        await video.current.play();
      }
      if (current !== request.current) return;
      next.getVideoTracks().forEach((track) => track.addEventListener("ended", () => {
        if (stream.current !== next) return;
        stop();
        report("unavailable");
      }, { once: true }));
      report("live");
      // Device names are only enumerated after the user has granted access.
      try {
        const available = await navigator.mediaDevices.enumerateDevices();
        if (current !== request.current) return;
        setDevices(available.filter((item) => item.kind === "videoinput"));
        setDevice(next.getVideoTracks()[0]?.getSettings().deviceId ?? selected);
      } catch { /* The preview can still work if enumeration is unavailable. */ }
    } catch (error) {
      if (current !== request.current) return;
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      if (video.current) video.current.srcObject = null;
      report(error instanceof DOMException && error.name === "NotAllowedError" ? "denied" : "unavailable");
    }
  }

  const active = state === "live" || state === "starting";
  return (
    <div className="stage-cam" data-camera-state={state}>
      <video ref={video} className="stage-cam__video" playsInline muted data-mirrored={mirrored} aria-label="Your camera" />
      {state !== "live" && (
        <div className="stage-cam__fallback">
          <div className="stage-cam__frame" aria-hidden><span /></div>
          <p className="studio-eyebrow">Your space. Your signal.</p>
          <h2>{state === "starting" ? "Opening your camera…" : state === "denied" ? "Camera access is blocked" : state === "unavailable" ? "Camera unavailable" : "The stage is yours."}</h2>
          <p>{state === "denied" ? "Allow camera access in your browser settings, then retry. You can keep creating cards without it." : state === "unavailable" ? "Check that your camera is connected and not in use elsewhere. Typed cards still work." : state === "starting" ? "Approve the browser’s camera request to start your local preview." : "Start your camera when you’re ready. Turn a thought into a card below."}</p>
        </div>
      )}
      <div className="stage-cam__badge"><span className={state === "live" ? "is-on" : ""} aria-hidden />Camera {state === "live" ? "on" : state === "starting" ? "starting" : "off"}</div>
      <div className="stage-cam__controls" aria-label="Camera controls">
        <button type="button" className={active ? "studio-button" : "studio-button studio-button--ember"} onClick={() => active ? stop() : void start()}>
          {state === "starting" ? "Cancel camera" : state === "live" ? "Stop camera" : state === "denied" || state === "unavailable" ? "Retry camera" : "Start camera"}
        </button>
        {devices.length > 0 && <label className="stage-cam__device">Camera device
          <select aria-label="Camera device" value={device} onChange={(event) => {
            const selected = event.target.value;
            setDevice(selected);
            if (state === "live") void start(selected);
          }}>
            <option value="">Default camera</option>
            {devices.map((item, index) => <option key={item.deviceId} value={item.deviceId}>{item.label || `Camera ${index + 1}`}</option>)}
          </select>
        </label>}
        <button type="button" className="studio-button" aria-pressed={mirrored} onClick={() => setMirrored((value) => !value)}>Mirror {mirrored ? "on" : "off"}</button>
      </div>
    </div>
  );
});
