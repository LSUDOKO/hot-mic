import { beforeEach, expect, it } from "vitest";
import { allow, PER_IP, resetLimits } from "@/lib/rate-limit";

beforeEach(resetLimits);

it("limits each IP per 10-minute window and resets after it", () => {
  for (let i = 0; i < PER_IP; i++) expect(allow("1.1.1.1", 0).ok).toBe(true);
  expect(allow("1.1.1.1", 0).ok).toBe(false);
  expect(allow("2.2.2.2", 0).ok).toBe(true);
  expect(allow("1.1.1.1", 10 * 60_000 + 1).ok).toBe(true);
});
