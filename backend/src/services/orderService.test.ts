import { afterEach, describe, expect, it, vi } from "vitest";
import { paymentSimulationOutcome } from "./orderService.js";

describe("paymentSimulationOutcome", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("returns true when PAYMENT_SIM_OUTCOME=success", () => {
    vi.stubEnv("PAYMENT_SIM_OUTCOME", "success");
    expect(paymentSimulationOutcome()).toBe(true);
  });

  it("returns false when PAYMENT_SIM_OUTCOME=failure", () => {
    vi.stubEnv("PAYMENT_SIM_OUTCOME", "failure");
    expect(paymentSimulationOutcome()).toBe(false);
  });

  it("uses Math.random when unset — success when random < 0.8", () => {
    vi.stubEnv("PAYMENT_SIM_OUTCOME", "");
    const spy = vi.spyOn(Math, "random").mockReturnValue(0.79);
    expect(paymentSimulationOutcome()).toBe(true);
    spy.mockReturnValue(0.8);
    expect(paymentSimulationOutcome()).toBe(false);
  });
});
