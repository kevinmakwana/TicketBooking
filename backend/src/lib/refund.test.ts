import { describe, it, expect } from "vitest";
import { computeTicketRefundPaise } from "./refund.js";

describe("computeTicketRefundPaise", () => {
  it("positive: refundable net and proportional GST refund", () => {
    const r = computeTicketRefundPaise({
      netLinePaise: 10_000,
      gstSharePaise: 1800,
      feeFlatPaise: 200,
      feePercent: 5,
    });
    expect(r.feeTotalPaise).toBe(700);
    expect(r.refundPaise).toBe(10_000 - 700 + Math.round((1800 * (10_000 - 700)) / 10_000));
  });

  it("positive: GST refund scales when only part of net is refundable", () => {
    const r = computeTicketRefundPaise({
      netLinePaise: 5000,
      gstSharePaise: 900,
      feeFlatPaise: 0,
      feePercent: 10,
    });
    const refundableNet = 4500;
    const expectedGst = Math.round((900 * refundableNet) / 5000);
    expect(r.refundPaise).toBe(refundableNet + expectedGst);
  });

  it("negative: fees can reduce refundable net to zero", () => {
    const r = computeTicketRefundPaise({
      netLinePaise: 1000,
      gstSharePaise: 180,
      feeFlatPaise: 2000,
      feePercent: 0,
    });
    expect(r.refundPaise).toBe(0);
  });

  it("negative: zero net line yields zero refund", () => {
    const r = computeTicketRefundPaise({
      netLinePaise: 0,
      gstSharePaise: 0,
      feeFlatPaise: 0,
      feePercent: 0,
    });
    expect(r.refundPaise).toBe(0);
  });
});
