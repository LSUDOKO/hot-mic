import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSpeech } from "@/hooks/useSpeech";

class Recognition {
  static last: Recognition;
  lang = ""; continuous = false; interimResults = false;
  onstart: (() => void) | null = null;
  onresult: ((e: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string }; length: number }[] }) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn(); abort = vi.fn();
  constructor() { Recognition.last = this; }
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });
function setup() {
  Object.defineProperty(window, "SpeechRecognition", { value: Recognition, configurable: true });
  return renderHook(() => useSpeech(vi.fn()));
}
describe("speech lifecycle", () => {
  it("reports listening only once the browser actually starts", () => {
    const { result } = setup();
    act(() => result.current.start());
    expect(result.current.status).toBe("starting");
    act(() => Recognition.last.onstart?.());
    expect(result.current.status).toBe("listening");
    act(() => result.current.stop());
    expect(result.current.status).toBe("off");
  });
  it("stops restarting and removes final callbacks on unmount", () => {
    vi.useFakeTimers();
    const { result, unmount } = setup();
    act(() => result.current.start());
    const r = Recognition.last;
    act(() => r.onend?.());
    unmount();
    vi.runAllTimers();
    expect(r.start).toHaveBeenCalledTimes(1);
    expect(r.abort).toHaveBeenCalledOnce();
    expect(r.onresult).toBeNull();
  });
  it("disables retries after permission failure", () => {
    const { result } = setup();
    act(() => result.current.start());
    act(() => Recognition.last.onerror?.({ error: "not-allowed" }));
    expect(result.current.status).toBe("blocked");
    expect(Recognition.last.onend).toBeNull();
  });
});
