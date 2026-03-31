/** Amount in minor units (paise when displaying INR). */
export function formatMoney(paise: number): string {
  const n = Number(paise);
  if (!Number.isFinite(n)) {
    return "—";
  }
  return (n / 100).toLocaleString(undefined, {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  });
}

/** MM:SS remaining until expiry (for order hold UI). */
export function formatOrderHoldCountdown(expiresMs: number): string {
  if (expiresMs <= 0) return "Expired";
  const m = Math.floor(expiresMs / 60000);
  const s = Math.floor((expiresMs % 60000) / 1000);
  return `${m}:${String(s).padStart(2, "0")}`;
}
