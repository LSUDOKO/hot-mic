import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useHotMic } from "@/hooks/useHotMic";
import { streamBurn } from "@/lib/burn-client";

vi.mock("@/hooks/useSpeech", () => ({ useSpeech: () => ({ status: "off", interim: "", start: vi.fn(), stop: vi.fn() }) }));
vi.mock("@/lib/burn-client", () => ({ BurnError: class extends Error {}, streamBurn: vi.fn() }));
const pending: { text: (p: string) => void; signal?: AbortSignal; resolve: (p: string) => void; reject: (e: Error) => void }[] = [];
const program = `root = Hud("Budget", [s])\ns = Split("Budget", 5000, 10, "INR")`;
afterEach(() => { cleanup(); pending.length = 0; vi.clearAllMocks(); vi.useRealTimers(); localStorage.clear(); });
function setup() {
  vi.mocked(streamBurn).mockImplementation((_req, text, signal) => new Promise((resolve, reject) => pending.push({ text, signal, resolve, reject })));
  return renderHook(() => useHotMic());
}
describe("shared generation lifecycle", () => {
  it("aborts on clear, eviction and unmount; ignores late chunks", async () => {
    const { result, unmount } = setup();
    act(() => { void result.current.burn("one"); void result.current.burn("two"); void result.current.burn("three"); void result.current.burn("four"); });
    expect(pending[0].signal?.aborted).toBe(true);
    act(() => result.current.clear());
    expect(pending.every((p) => p.signal?.aborted)).toBe(true);
    act(() => pending[0].text(program));
    expect(result.current.cards).toHaveLength(0);
    act(() => { void result.current.burn("five"); });
    unmount();
    expect(pending[4].signal?.aborted).toBe(true);
  });
  it("retains committed card after invalid refine and undoes valid revision with state", async () => {
    const { result } = setup();
    act(() => { void result.current.burn("budget"); });
    await act(async () => pending[0].resolve(program));
    const id = result.current.cards[0].id;
    act(() => result.current.updateState(id, { "split:Budget": { value: 12 } }));
    act(() => { void result.current.refine(result.current.cards[0], "14 people"); });
    expect(result.current.cards[0].program).toBe(program);
    await act(async () => pending[1].resolve("bad"));
    expect(result.current.cards[0]).toMatchObject({ id, program, status: "error" });
    act(() => { void result.current.retry(result.current.cards[0]); });
    await act(async () => pending[2].resolve(program.replace("10,", "14,")));
    expect(result.current.cards[0].formState).toEqual({});
    act(() => result.current.undo(id));
    expect(result.current.cards[0]).toMatchObject({ program, formState: { "split:Budget": { value: 12 } } });
  });
  it("keeps repeated refinement history within the API body limit", async () => {
    const { result } = setup();
    const large = `root = Hud("Notes", [n])\nn = Note("${"x".repeat(5800)}", "info")`;
    act(() => { void result.current.burn("notes"); });
    await act(async () => pending[0].resolve(large));
    for (let i = 1; i <= 4; i++) {
      act(() => { void result.current.refine(result.current.cards[0], `change title ${i}`); });
      const request = vi.mocked(streamBurn).mock.calls.at(-1)![0];
      expect(new TextEncoder().encode(JSON.stringify(request)).length).toBeLessThanOrEqual(16000);
      await act(async () => pending[i].resolve(large));
    }
    expect(vi.mocked(streamBurn).mock.calls.at(-1)![0].history).toHaveLength(4);
  });
  it("persists changing timer state without waiting for it to stop", async () => {
    const { result } = setup();
    act(() => { void result.current.burn("timer"); });
    await act(async () => pending[0].resolve('root = Hud("Timebox", [t])\nt = Timer("Discussion", 300)'));
    vi.useFakeTimers();
    act(() => result.current.setSaving(true));
    act(() => vi.advanceTimersByTime(0));
    const id = result.current.cards[0].id;
    for (let remaining = 10; remaining > 0; remaining--) {
      act(() => result.current.updateState(id, { "timer:Discussion": { value: remaining } }));
      act(() => vi.advanceTimersByTime(250));
    }
    expect(JSON.parse(localStorage.getItem("hot-mic:session:v1")!).cards[0].formState["timer:Discussion"].value).toBeLessThan(10);
    act(() => result.current.discardSession());
    act(() => vi.advanceTimersByTime(2000));
    expect(localStorage.length).toBe(0);
  });
  it("does not persist without explicit consent and can discard a saved session", async () => {
    const { result } = setup();
    act(() => { void result.current.burn("budget"); });
    await act(async () => pending[0].resolve(program));
    expect(localStorage.length).toBe(0);
    act(() => result.current.setSaving(true));
    await waitFor(() => expect(localStorage.length).toBe(1));
    act(() => result.current.discardSession());
    expect(localStorage.length).toBe(0);
    expect(result.current.saving).toBe(false);
  });
});
