/** ISO 4217 code for Indian Rupee — default for all events in this app. */
export const DEFAULT_EVENT_CURRENCY = "INR" as const;

/**
 * All monetary integers in the API/DB are **minor units** in paise when
 * `Event.currency` is INR (₹1 = 100 paise). The `Event.currency` field
 * identifies which ISO 4217 code applies.
 */
