import { describe, expect, it } from "vitest";
import { Decision, slackPayload } from "@/lib/decision";

describe("decision payloads", () => {
  it("validates decisions", () => {
    expect(Decision.safeParse({ decision: "Goa" }).success).toBe(true);
    expect(Decision.safeParse({ decision: "  " }).success).toBe(false);
    expect(Decision.safeParse({ decision: "x".repeat(281) }).success).toBe(false);
  });
  it("escapes Slack control characters", () => {
    const { text } = slackPayload({ decision: "<!channel> & go", card: "a <b>" });
    expect(text).not.toContain("<!channel>");
    expect(text).toContain("&lt;!channel&gt; &amp; go");
  });
});
