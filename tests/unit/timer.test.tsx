import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Renderer } from "@openuidev/react-lang";
import { library } from "@/lib/hud/library";

const program = 'root = Hud("Timebox", [t])\nt = Timer("Discussion", 300)';
const time = () => screen.getByRole("timer").textContent;
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T12:00:00Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Timer through the real OpenUI Renderer", () => {
  it("starts paused and only counts down after the host starts it", () => {
    render(<Renderer response={program} library={library} />);
    expect(time()).toBe("5:00");
    expect(screen.getByRole("status").textContent).toBe("Paused");
    advance(10_000);
    expect(time()).toBe("5:00");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    advance(2_000);
    expect(time()).toBe("4:58");
    expect(screen.getByRole("timer").getAttribute("aria-label")).toBe("Discussion: 298 seconds remaining");
  });

  it("Pause preserves fractional remaining time and Start resumes only deliberately", () => {
    render(<Renderer response={program} library={library} />);
    fireEvent.click(screen.getByText("Start"));
    advance(1_250);
    fireEvent.click(screen.getByText("Pause"));
    expect(time()).toBe("4:59");
    expect(vi.getTimerCount()).toBe(0);
    advance(10_000);
    expect(time()).toBe("4:59");
    fireEvent.click(screen.getByText("Start"));
    advance(750);
    expect(time()).toBe("4:58");
  });

  it("Reset while running restores the full duration and leaves it paused", () => {
    const onStateUpdate = vi.fn();
    render(<Renderer response={program} library={library} onStateUpdate={onStateUpdate} />);
    fireEvent.click(screen.getByText("Start"));
    advance(5_000);
    fireEvent.click(screen.getByText("Reset"));
    expect(time()).toBe("5:00");
    expect(screen.getByText("Start")).toBeTruthy();
    expect(vi.getTimerCount()).toBe(0);
    advance(5_000);
    expect(time()).toBe("5:00");
    expect(onStateUpdate.mock.calls.at(-1)![0]["timer:Discussion"].value).toBe(300);
  });

  it("persists numeric remaining only and never automatically resumes after hydration", () => {
    const onStateUpdate = vi.fn();
    const view = render(<Renderer response={program} library={library} onStateUpdate={onStateUpdate} />);
    fireEvent.click(screen.getByText("Start"));
    advance(12_000);
    const state = onStateUpdate.mock.calls.at(-1)![0];
    expect(state["timer:Discussion"].value).toBe(288);
    expect(typeof state["timer:Discussion"].value).toBe("number");
    expect(Object.keys(state)).toEqual(["timer:Discussion"]);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    advance(60_000);
    render(<Renderer response={program} library={library} initialState={state} />);
    expect(time()).toBe("4:48");
    expect(screen.getByText("Start")).toBeTruthy();
    expect(vi.getTimerCount()).toBe(0);
    advance(20_000);
    expect(time()).toBe("4:48");
    fireEvent.click(screen.getByText("Start"));
    advance(1_000);
    expect(time()).toBe("4:47");
  });

  it("catches up after background drift instead of decrementing one tick", () => {
    render(<Renderer response={program} library={library} />);
    fireEvent.click(screen.getByText("Start"));
    // Clock moves but intervals have not fired (a suspended/background tab).
    vi.setSystemTime(Date.now() + 70_000);
    advance(250);
    expect(time()).toBe("3:50");
    vi.setSystemTime(Date.now() + 1_000_000);
    advance(250);
    expect(time()).toBe("0:00");
    expect(screen.getByRole("status").textContent).toBe("Time’s up!");
    expect((screen.getByText("Start") as HTMLButtonElement).disabled).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    fireEvent.click(screen.getByText("Reset"));
    expect(time()).toBe("5:00");
  });

  it("pausing between ticks uses the real deadline, and unmount cleans the interval", () => {
    const view = render(<Renderer response={program} library={library} />);
    fireEvent.click(screen.getByText("Start"));
    vi.setSystemTime(Date.now() + 90_000);
    fireEvent.click(screen.getByText("Pause"));
    expect(time()).toBe("3:30");
    fireEvent.click(screen.getByText("Start"));
    expect(vi.getTimerCount()).toBe(1);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("disables Start and Reset during incomplete initial streaming", () => {
    const onStateUpdate = vi.fn();
    const partial = 'root = Hud("Timebox", [t])\nt = Timer("Discussion", 300';
    const view = render(<Renderer response={partial} library={library} isStreaming onStateUpdate={onStateUpdate} />);
    expect((screen.getByText("Start") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText("Reset") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText("Start"));
    fireEvent.click(screen.getByText("Reset"));
    advance(10_000);
    expect(onStateUpdate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    view.rerender(<Renderer response={program} library={library} isStreaming={false} onStateUpdate={onStateUpdate} />);
    expect(time()).toBe("5:00");
    expect((screen.getByText("Start") as HTMLButtonElement).disabled).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("restores completion safely and supports a 24-hour duration", () => {
    const view = render(<Renderer response={program} library={library} initialState={{ "timer:Discussion": { value: 0 } }} />);
    expect(time()).toBe("0:00");
    expect(screen.getByText("Time’s up!")).toBeTruthy();
    expect(vi.getTimerCount()).toBe(0);
    view.unmount();
    render(<Renderer response={'root = Hud("Timebox", [t])\nt = Timer("Long round", 86400)'} library={library} />);
    expect(time()).toBe("24:00:00");
  });
});
