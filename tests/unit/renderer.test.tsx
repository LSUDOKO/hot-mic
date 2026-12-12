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

  it("split slider recomputes the per-person share", () => {
    mount(`root = Hud("x", [s])
s = Split("Trip", 50000, 10, "₹")`);
    expect(screen.getByText(/5,000/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("People"), { target: { value: "20" } });
    expect(screen.getByText(/2,500/)).toBeTruthy();
  });
});
