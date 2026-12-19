import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, act } from "@testing-library/react";
import { Renderer } from "@openuidev/react-lang";
import { library } from "@/lib/hud/library";

function mount(program: string, onAction = vi.fn()) {
  render(<Renderer response={program} library={library} isStreaming={false} onAction={onAction} />);
  return onAction;
}

afterEach(cleanup);

describe("HUD cards rendered by OpenUI", () => {
  it("renders a full card from OpenUI Lang", () => {
    mount(`root = Hud("Sales", [s, b])
s = Stat("Sales", "90", "+125%", "up")
b = Bars("Quarter", ["Q2", "Q3"], [40, 90])`);
    expect(screen.getByTestId("hud-card")).toBeTruthy();
    expect(screen.getAllByText("90").length).toBe(2);
    expect(screen.getByText("Q3")).toBeTruthy();
  });

  it("@ToAssistant fires a continue_conversation action", () => {
    const onAction = mount(`root = Hud("x", [b])
b = HudButton("Refine", @ToAssistant("Add owners"))`);
    fireEvent.click(screen.getByText("Refine"));
    expect(onAction).toHaveBeenCalledTimes(1);
    const e = onAction.mock.calls[0][0];
    expect(e.type).toBe("continue_conversation");
  });

  it("@LogDecision fires the custom action with its params", () => {
    const onAction = mount(`root = Hud("x", [b])
b = HudButton("Lock", @LogDecision("Offsite in Goa"))`);
    fireEvent.click(screen.getByText("Lock"));
    const e = onAction.mock.calls[0][0];
    expect(e.type).toBe("LogDecision");
    expect(e.params).toMatchObject({ decision: "Offsite in Goa" });
  });

  it("poll votes are local state and Lock it in logs the leader", () => {
    const onAction = mount(`root = Hud("x", [p])
p = Poll("trip", "Where?", ["Goa", "Manali"])`);
    act(() => {
      fireEvent.click(screen.getByText("Manali"));
    });
    act(() => {
      fireEvent.click(screen.getByText("Manali"));
    });
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Lock it in"));
    const e = onAction.mock.calls[0][0];
    expect(e.type).toBe("LogDecision");
    expect(String(e.params.decision)).toContain("Manali");
  });

  it("poll ties have no unique leader and cannot be locked", () => {
    const onAction = mount('root = Hud("Vote", [p])\np = Poll("trip", "Where?", ["Goa", "Manali"])');
    expect((screen.getByText("Lock it in") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText("Goa"));
    fireEvent.click(screen.getByText("Manali"));
    expect(screen.getByRole("status").textContent).toContain("Tie");
    expect(document.querySelectorAll(".is-leading")).toHaveLength(0);
    fireEvent.click(screen.getByText("Lock it in"));
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Goa"));
    expect(screen.getByRole("button", { name: "Goa: 2 votes" })).toBeTruthy();
    fireEvent.click(screen.getByText("Lock it in"));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect((screen.getByRole("button", { name: "Goa: 2 votes" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText("Goa"));
    fireEvent.click(screen.getByText("Lock it in"));
    expect(onAction).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Reset"));
    expect((screen.getByRole("button", { name: "Goa: 0 votes" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByText("Lock it in") as HTMLButtonElement).disabled).toBe(true);
  });

  it("restores a locked poll without reopening voting or firing a decision", () => {
    const program = 'root = Hud("Vote", [p])\np = Poll("trip", "Where?", ["Goa", "Manali"])';
    const onStateUpdate = vi.fn();
    const first = render(<Renderer response={program} library={library} onStateUpdate={onStateUpdate} />);
    fireEvent.click(screen.getByText("Goa"));
    fireEvent.click(screen.getByText("Lock it in"));
    const initialState = onStateUpdate.mock.calls.at(-1)![0];
    first.unmount();
    const onAction = vi.fn();
    render(<Renderer response={program} library={library} initialState={initialState} onAction={onAction} />);
    expect(screen.getByText("Locked: Goa")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Goa: 1 vote" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText("Lock it in"));
    expect(onAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Reset"));
    fireEvent.click(screen.getByText("Manali"));
    expect(screen.getByRole("button", { name: "Manali: 1 vote" })).toBeTruthy();
  });

  it("disables Poll, Checklist and Split while streaming, then exposes their ARIA state", () => {
    const program = `root = Hud("Plan", [p, c, s])
 p = Poll("vote", "Where?", ["Goa", "Manali"])
 c = Checklist("Launch", ["Run tests", "Deploy"])
 s = Split("Trip", 50000, 10, "₹")`;
    const onStateUpdate = vi.fn();
    const view = render(<Renderer response={program} library={library} isStreaming onStateUpdate={onStateUpdate} />);
    const check = screen.getByRole("checkbox", { name: "Run tests" }) as HTMLButtonElement;
    expect(check.disabled).toBe(true);
    expect(check.getAttribute("aria-checked")).toBe("false");
    expect((screen.getByLabelText("People") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Goa: 0 votes" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(check);
    fireEvent.change(screen.getByLabelText("People"), { target: { value: "20" } });
    expect(onStateUpdate).not.toHaveBeenCalled();
    view.rerender(<Renderer response={program} library={library} isStreaming={false} onStateUpdate={onStateUpdate} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Run tests" }));
    expect(screen.getByRole("checkbox", { name: "Run tests" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("1/2")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Run tests" }));
    expect(screen.getByRole("checkbox", { name: "Run tests" }).getAttribute("aria-checked")).toBe("false");
    fireEvent.change(screen.getByLabelText("People"), { target: { value: "14" } });
    expect(screen.getByLabelText("People").getAttribute("aria-valuetext")).toBe("14 people");
  });

  it("Bars uses one signed zero baseline and exposes exact values with units", () => {
    mount('root = Hud("Change", [b])\nb = Bars("Delta", ["Loss", "Gain", "Flat"], [-20, 30.125, 0], "users")');
    const loss = screen.getByRole("img", { name: "Loss: -20 users" });
    const gain = screen.getByRole("img", { name: "Gain: 30.125 users" });
    const flat = screen.getByRole("img", { name: "Flat: 0 users" });
    const zero = loss.querySelector<HTMLElement>(".hud-bars__zero")!.style.left;
    expect(parseFloat(zero)).toBeCloseTo(20 / 50.125 * 100);
    expect(gain.querySelector<HTMLElement>(".hud-bars__fill")!.style.left).toBe(zero);
    expect(loss.querySelector<HTMLElement>(".hud-bars__fill")!.style.left).toBe("0%");
    expect(flat.querySelector<HTMLElement>(".hud-bars__fill")!.style.width).toBe("0%");
    expect(screen.getByText("-20 users")).toBeTruthy();
  });

  it("all-negative bars end at the right-hand zero, without losing the sign", () => {
    mount('root = Hud("Change", [b])\nb = Bars("Delta", ["A", "B"], [-10, -20], "%")');
    expect(screen.getByRole("img", { name: "A: -10 %" }).querySelector<HTMLElement>(".hud-bars__zero")!.style.left).toBe("100%");
    expect(screen.getByRole("img", { name: "B: -20 %" }).querySelector<HTMLElement>(".hud-bars__fill")!.style.width).toBe("100%");
  });

  it("split slider recomputes the per-person share", () => {
    mount(`root = Hud("x", [s])
s = Split("Trip", 50000, 10, "₹")`);
    expect(screen.getByText(/5,000/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("People"), { target: { value: "20" } });
    expect(screen.getByText(/2,500/)).toBeTruthy();
  });
});
