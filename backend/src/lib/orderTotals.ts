/** Allocate integer discount across lines proportional to weights; sums exactly to discount. */
export function allocateDiscountPaise(weights: number[], discount: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0) return [];
  if (sum === 0) return weights.map(() => 0);
  const raw = weights.map((w) => (discount * w) / sum);
  const floors = raw.map((x) => Math.floor(x));
  let rem = discount - floors.reduce((a, b) => a + b, 0);
  const order = [...raw.keys()].sort(
    (a, b) => raw[b] - Math.floor(raw[b]) - (raw[a] - Math.floor(raw[a]))
  );
  for (let k = 0; k < rem; k++) floors[order[k % order.length]]++;
  return floors;
}

/** Split GST across lines by net line amount; sums to gstTotalPaise. */
export function allocateGstPaise(netLines: number[], gstTotalPaise: number): number[] {
  const sum = netLines.reduce((a, b) => a + b, 0);
  if (netLines.length === 0) return [];
  if (sum === 0) return netLines.map(() => 0);
  const raw = netLines.map((n) => (gstTotalPaise * n) / sum);
  const floors = raw.map((x) => Math.floor(x));
  let rem = gstTotalPaise - floors.reduce((a, b) => a + b, 0);
  const order = [...raw.keys()].sort(
    (a, b) => raw[b] - Math.floor(raw[b]) - (raw[a] - Math.floor(raw[a]))
  );
  for (let k = 0; k < rem; k++) floors[order[k % order.length]]++;
  return floors;
}

export function computeOrderMoney(input: {
  gstRate: number;
  unitPricesPaise: number[];
  discountPaise: number;
}): {
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  gstPaise: number;
  totalPaise: number;
  perTicket: Array<{
    allocatedDiscountPaise: number;
    netLinePaise: number;
    gstSharePaise: number;
  }>;
} {
  const subtotalPaise = input.unitPricesPaise.reduce((a, b) => a + b, 0);
  const discountPaise = Math.min(input.discountPaise, subtotalPaise);
  const taxablePaise = subtotalPaise - discountPaise;
  const gstPaise = Math.round(taxablePaise * input.gstRate);
  const totalPaise = taxablePaise + gstPaise;

  const allocDisc = allocateDiscountPaise(input.unitPricesPaise, discountPaise);
  const netLines = input.unitPricesPaise.map((u, i) => u - allocDisc[i]);
  const gstShares = allocateGstPaise(netLines, gstPaise);

  return {
    subtotalPaise,
    discountPaise,
    taxablePaise,
    gstPaise,
    totalPaise,
    perTicket: input.unitPricesPaise.map((_, i) => ({
      allocatedDiscountPaise: allocDisc[i],
      netLinePaise: netLines[i],
      gstSharePaise: gstShares[i],
    })),
  };
}
