/**
 * Refund after partial cancellation:
 * - Fee is applied to the pre-GST net amount for that ticket (flat + percent).
 * - GST is refunded proportionally to the refundable net so the customer receives
 *   the same tax treatment as the original charge (documented in README).
 */
export function computeTicketRefundPaise(input: {
  netLinePaise: number;
  gstSharePaise: number;
  feeFlatPaise: number;
  feePercent: number;
}): { refundPaise: number; feeTotalPaise: number } {
  const pctFee = Math.round((input.netLinePaise * input.feePercent) / 100);
  const feeTotalPaise = input.feeFlatPaise + pctFee;
  const refundableNet = Math.max(0, input.netLinePaise - feeTotalPaise);
  const gstRefund =
    input.netLinePaise > 0
      ? Math.round((input.gstSharePaise * refundableNet) / input.netLinePaise)
      : 0;
  return {
    feeTotalPaise: Math.min(feeTotalPaise, input.netLinePaise),
    refundPaise: refundableNet + gstRefund,
  };
}
