/** After payment, checkout saves here so the home page can link back to tickets. */
export const LAST_ORDER_STORAGE_KEY = "hopp.lastOrder.v1";

export type LastOrderPayload = {
  orderId: string;
  userId: string;
  eventTitle: string;
};

export function saveLastOrderToSession(p: LastOrderPayload) {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(LAST_ORDER_STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* quota / private mode */
  }
}
