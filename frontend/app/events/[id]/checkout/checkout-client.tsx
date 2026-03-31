"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiGet, apiSend } from "@/lib/api";
import { mergeDraftAttendees } from "@/lib/checkoutDraft";
import { formatMoney, formatOrderHoldCountdown } from "@/lib/format";
import { saveLastOrderToSession } from "@/lib/lastOrder";

const USER_ID = "demo-user";

const LIVE_POLL_MS = 5000;
const PROMO_DEBOUNCE_MS = 400;

const checkoutStorageKey = (eventId: string) => `hopp.checkout.v1.${eventId}`;

type PendingCheckoutDraft = {
  orderId: string;
  promo: string;
  /** Local attendee fields (not saved to API until Pay). */
  attendeesByTicketId: Record<string, { name: string; email: string }>;
};

function readCheckoutDraft(eventId: string): PendingCheckoutDraft | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(checkoutStorageKey(eventId));
    if (!raw) return null;
    const p = JSON.parse(raw) as PendingCheckoutDraft;
    if (!p?.orderId) return null;
    p.attendeesByTicketId ??= {};
    return p;
  } catch {
    return null;
  }
}

function writeCheckoutDraft(eventId: string, draft: PendingCheckoutDraft) {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(checkoutStorageKey(eventId), JSON.stringify(draft));
  } catch {
    /* quota / private mode */
  }
}

function clearCheckoutDraft(eventId: string) {
  if (typeof sessionStorage === "undefined") return;
  sessionStorage.removeItem(checkoutStorageKey(eventId));
}

function PromoLineDetailList({
  preview,
}: {
  preview: PromoPreviewOk | PromoPreviewErr;
}) {
  const details =
    "lineDetails" in preview && preview.lineDetails?.length
      ? preview.lineDetails
      : null;
  if (!details) return null;
  return (
    <ul className="mt-2 space-y-1 rounded border border-zinc-100 bg-white p-2 text-xs text-zinc-700">
      {details.map((row, i) => (
        <li key={`${row.tierId}-${i}`} className="flex flex-col gap-0.5 sm:flex-row sm:justify-between">
          <span>
            {row.tierName} · {formatMoney(row.unitPriceLockedPaise)}
          </span>
          <span
            className={
              row.eligible ? "text-green-800" : "text-amber-900"
            }
          >
            {row.eligible
              ? "Eligible for promo"
              : "Excluded (tier not in this promo)"}
          </span>
        </li>
      ))}
    </ul>
  );
}


type Tier = {
  id: string;
  name: string;
  basePricePaise: number;
  capacity: number;
  threshold1Pct: number;
  bump1Pct: number;
  threshold2Pct: number;
  bump2Pct: number;
  currentUnitPricePaise: number;
  percentSoldCommitted: number;
  available: number;
  thresholdHint: string;
};

export type EventPayload = {
  event: {
    id: string;
    title: string;
    gstRate: string;
    /** ISO 4217; monetary fields use minor units (paise when INR) */
    currency: string;
    tiers: Tier[];
  };
};

type PromoLineDetail = {
  tierId: string;
  tierName: string;
  unitPriceLockedPaise: number;
  eligible: boolean;
  reason: "included" | "tier_excluded_by_promo";
};

type PromoPreviewOk = {
  ok: true;
  discountPaise: number;
  eligibleSubtotalPaise: number;
  message: string;
  lineDetails: PromoLineDetail[];
};

type PromoPreviewErr = {
  ok: false;
  error: string;
  lineDetails?: PromoLineDetail[];
};

type OrderTicket = {
  id: string;
  tierId: string;
  status: string;
  unitPriceLockedPaise: number;
  allocatedDiscountPaise: number;
  netLinePaise: number;
  gstSharePaise: number;
  attendeeName: string | null;
  attendeeEmail: string | null;
  tier: { name: string };
};

type Order = {
  id: string;
  status: string;
  subtotalPaise: number;
  discountPaise: number;
  taxablePaise: number;
  gstPaise: number;
  totalPaise: number;
  expiresAt: string;
  tickets: OrderTicket[];
  eventId?: string;
  event?: { id: string };
  promoCode?: { code: string } | null;
};

export function CheckoutClient({ initial }: { initial: EventPayload }) {
  const [liveEvent, setLiveEvent] = useState(initial.event);
  const { event } = initial;
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(initial.event.tiers.map((t) => [t.id, 0]))
  );
  const [order, setOrder] = useState<Order | null>(null);
  const [promo, setPromo] = useState("");
  const [promoMsg, setPromoMsg] = useState<string | null>(null);
  const [promoPreview, setPromoPreview] = useState<
    PromoPreviewOk | PromoPreviewErr | null
  >(null);
  const [err, setErr] = useState<string | null>(null);
  const [payLoading, setPayLoading] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [restorePending, setRestorePending] = useState(true);
  const previewSeq = useRef(0);

  const tiers = liveEvent.tiers;

  const lines = useMemo(
    () =>
      tiers
        .map((t) => ({ tierId: t.id, quantity: qty[t.id] ?? 0 }))
        .filter((l) => l.quantity > 0),
    [tiers, qty]
  );

  const totalQty = lines.reduce((s, l) => s + l.quantity, 0);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  /** Resume a pending hold after navigating away (order lives on server; React state does not). */
  useEffect(() => {
    const draft = readCheckoutDraft(event.id);
    if (!draft) {
      setRestorePending(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const { order: o } = await apiGet<{ order: Order }>(
          `/api/orders/${draft.orderId}?userId=${encodeURIComponent(USER_ID)}`
        );
        if (cancelled) return;
        const evId = o.eventId ?? o.event?.id;
        if (evId !== event.id) {
          clearCheckoutDraft(event.id);
          return;
        }
        if (o.status !== "pending_payment") {
          clearCheckoutDraft(event.id);
          return;
        }
        if (new Date(o.expiresAt).getTime() <= Date.now()) {
          clearCheckoutDraft(event.id);
          return;
        }
        const merged = mergeDraftAttendees(o, draft.attendeesByTicketId);
        setOrder(merged);
        setPromo(draft.promo?.trim() || o.promoCode?.code || "");
        setPromoMsg(null);
        setPromoPreview(null);
      } catch {
        clearCheckoutDraft(event.id);
      } finally {
        if (!cancelled) setRestorePending(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [event.id]);

  useEffect(() => {
    if (order?.status === "paid") {
      clearCheckoutDraft(event.id);
      return;
    }
    if (!order || order.status !== "pending_payment") return;
    writeCheckoutDraft(event.id, {
      orderId: order.id,
      promo: promo.trim(),
      attendeesByTicketId: Object.fromEntries(
        order.tickets.map((t) => [
          t.id,
          { name: t.attendeeName ?? "", email: t.attendeeEmail ?? "" },
        ])
      ),
    });
  }, [event.id, order, promo]);

  useEffect(() => {
    if (!order || order.status !== "pending_payment") return;
    if (new Date(order.expiresAt).getTime() > Date.now()) return;
    clearCheckoutDraft(event.id);
  }, [order, event.id, now]);

  useEffect(() => {
    if (order) return;
    const fetchEvent = async () => {
      try {
        const data = await apiGet<EventPayload>(`/api/events/${event.id}`);
        setLiveEvent(data.event);
      } catch {
        /* ignore poll errors */
      }
    };
    void fetchEvent();
    const id = setInterval(fetchEvent, LIVE_POLL_MS);
    return () => clearInterval(id);
  }, [event.id, order]);

  useEffect(() => {
    if (order) return;
    setQty((q) => {
      let changed = false;
      const next = { ...q };
      for (const t of tiers) {
        const n = next[t.id] ?? 0;
        if (n > t.available) {
          next[t.id] = t.available;
          changed = true;
        }
      }
      return changed ? next : q;
    });
  }, [tiers, order]);

  useEffect(() => {
    if (order) return;
    const code = promo.trim();
    if (!code || totalQty === 0) {
      setPromoPreview(null);
      return;
    }
    const seq = ++previewSeq.current;
    const t = setTimeout(async () => {
      try {
        const res = await apiSend<PromoPreviewOk | PromoPreviewErr>(
          "/api/orders/promo-preview",
          "POST",
          { eventId: event.id, code, lines }
        );
        if (seq !== previewSeq.current) return;
        setPromoPreview(res);
      } catch (e) {
        if (seq !== previewSeq.current) return;
        setPromoPreview({
          ok: false,
          error: (e as Error).message,
        });
      }
    }, PROMO_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [promo, lines, event.id, totalQty, order]);

  useEffect(() => {
    if (!order || order.status !== "pending_payment") return;
    const code = promo.trim();
    if (!code) {
      setPromoPreview(null);
      return;
    }
    const seq = ++previewSeq.current;
    const t = setTimeout(async () => {
      try {
        const res = await apiSend<PromoPreviewOk | PromoPreviewErr>(
          "/api/orders/promo-preview",
          "POST",
          {
            eventId: event.id,
            code,
            lines: order.tickets.map((t) => ({
              tierId: t.tierId,
              quantity: 1,
            })),
          }
        );
        if (seq !== previewSeq.current) return;
        setPromoPreview(res);
      } catch (e) {
        if (seq !== previewSeq.current) return;
        setPromoPreview({
          ok: false,
          error: (e as Error).message,
        });
      }
    }, PROMO_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [promo, order, event.id]);

  const expiresMs = order
    ? new Date(order.expiresAt).getTime() - now
    : null;
  const countdown =
    expiresMs != null && expiresMs > 0
      ? formatOrderHoldCountdown(expiresMs)
      : order
        ? formatOrderHoldCountdown(0)
        : null;

  const allAttendeesValid =
    order != null &&
    order.status === "pending_payment" &&
    order.tickets.every(
      (t) => Boolean(t.attendeeName?.trim() && t.attendeeEmail?.trim())
    );

  const startCheckout = async () => {
    setErr(null);
    try {
      const { order: o } = await apiSend<{ order: Order }>(
        "/api/orders",
        "POST",
        { userId: USER_ID, eventId: event.id, lines }
      );
      setOrder(o);
      setPromoMsg(null);
      setPromoPreview(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const applyPromo = async () => {
    if (!order) return;
    setErr(null);
    /** Typed attendees only live in React until Pay PATCH; server tickets still have nulls. */
    const attendeeByTicketId = new Map(
      order.tickets.map((t) => [
        t.id,
        { attendeeName: t.attendeeName, attendeeEmail: t.attendeeEmail },
      ])
    );
    try {
      const { order: o } = await apiSend<{ order: Order }>(
        `/api/orders/${order.id}/promo`,
        "POST",
        { code: promo }
      );
      setOrder({
        ...o,
        tickets: o.tickets.map((t) => {
          const prev = attendeeByTicketId.get(t.id);
          return {
            ...t,
            attendeeName: prev?.attendeeName ?? t.attendeeName,
            attendeeEmail: prev?.attendeeEmail ?? t.attendeeEmail,
          };
        }),
      });
      setPromoMsg("Promo applied.");
    } catch (e) {
      setPromoMsg((e as Error).message);
    }
  };

  const updateAttendee = (
    ticketId: string,
    field: "name" | "email",
    value: string
  ) => {
    if (!order) return;
    setOrder({
      ...order,
      tickets: order.tickets.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              ...(field === "name"
                ? { attendeeName: value }
                : { attendeeEmail: value }),
            }
          : t
      ),
    });
  };

  const pay = async () => {
    if (!order) return;
    setErr(null);
    setPayLoading(true);
    try {
      const attendees = order.tickets.map((t) => ({
        ticketId: t.id,
        name: t.attendeeName!.trim(),
        email: t.attendeeEmail!.trim(),
      }));
      await apiSend<{ order: Order }>(
        `/api/orders/${order.id}/attendees`,
        "PATCH",
        { attendees }
      );
      const { order: o } = await apiSend<{ order: Order }>(
        `/api/orders/${order.id}/pay`,
        "POST",
        {}
      );
      setOrder(o);
      clearCheckoutDraft(event.id);
      saveLastOrderToSession({
        orderId: o.id,
        userId: USER_ID,
        eventTitle: event.title,
      });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setPayLoading(false);
    }
  };

  const gstRate = Number(event.gstRate);

  return (
    <div className="mx-auto min-h-full max-w-3xl space-y-8 bg-zinc-50 p-6 text-zinc-950">
      <div>
        <p className="text-sm text-zinc-500">Hopp checkout</p>
        <h1 className="text-2xl font-semibold text-zinc-900">{event.title}</h1>
        <p className="text-sm text-zinc-600">
          GST rate {Math.round(gstRate * 100)}% included in breakdown.
          {" "}
          · Amounts in {event.currency ?? "INR"} (minor units; 100 = ₹1).
        </p>
      </div>

      {!order && restorePending && (
        <p className="text-sm text-zinc-600">
          Checking for an in-progress checkout…
        </p>
      )}

      {!order && !restorePending && (
        <section className="space-y-4 rounded-lg border border-zinc-200 bg-white p-4 text-zinc-900 shadow-sm">
          <h2 className="font-medium text-zinc-900">1. Ticket selection (live price)</h2>
          <p className="text-xs text-zinc-500">
            Prices refresh every {LIVE_POLL_MS / 1000}s while you are on this step.
          </p>
          <ul className="space-y-3">
            {tiers.map((t) => (
              <li
                key={t.id}
                className="flex flex-col gap-2 rounded border border-zinc-100 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="font-medium text-zinc-900">{t.name}</div>
                  <div className="text-sm text-zinc-600">
                    {formatMoney(t.currentUnitPricePaise)} now ·{" "}
                    {t.percentSoldCommitted.toFixed(1)}% committed (sold +
                    reserved)
                  </div>
                  <div className="text-xs text-amber-800">
                    Price increases at &gt;{t.threshold1Pct}% sold (+{t.bump1Pct}
                    %), again at &gt;{t.threshold2Pct}% (+{t.bump2Pct}% on top).
                  </div>
                  <div className="text-xs text-zinc-500">{t.thresholdHint}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="rounded border px-2 py-1"
                    onClick={() =>
                      setQty((q) => ({
                        ...q,
                        [t.id]: Math.max(0, (q[t.id] ?? 0) - 1),
                      }))
                    }
                  >
                    −
                  </button>
                  <span className="w-8 text-center">{qty[t.id] ?? 0}</span>
                  <button
                    type="button"
                    className="rounded border px-2 py-1"
                    onClick={() =>
                      setQty((q) => ({
                        ...q,
                        [t.id]: Math.min(
                          t.available,
                          (q[t.id] ?? 0) + 1
                        ),
                      }))
                    }
                  >
                    +
                  </button>
                  <span className="text-xs text-zinc-500">
                    {t.available} left
                  </span>
                </div>
              </li>
            ))}
          </ul>

          <div className="space-y-2 rounded border border-zinc-100 bg-zinc-50/80 p-3 text-zinc-900">
            <h3 className="text-sm font-medium text-zinc-900">Promo code (preview)</h3>
            <div className="flex flex-wrap gap-2">
              <input
                className="flex-1 rounded border px-2 py-1 text-sm"
                value={promo}
                onChange={(e) => setPromo(e.target.value.toUpperCase())}
                placeholder="EARLY15 — validate before checkout"
              />
            </div>
            {promoPreview && promo.trim() && totalQty > 0 && (
              <div>
                <p
                  className={`text-sm ${promoPreview.ok ? "text-green-800" : "text-red-800"}`}
                >
                  {promoPreview.ok
                    ? `${promoPreview.message} · est. discount ${formatMoney(promoPreview.discountPaise)} on eligible subtotal ${formatMoney(promoPreview.eligibleSubtotalPaise)}.`
                    : promoPreview.error}
                </p>
                <PromoLineDetailList preview={promoPreview} />
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={totalQty === 0}
            onClick={startCheckout}
            className="rounded bg-zinc-900 px-4 py-2 text-white disabled:opacity-40"
          >
            Start checkout (locks prices for 10 min)
          </button>
        </section>
      )}

      {order && order.status === "pending_payment" && (
        <>
          <section className="space-y-3 rounded-lg border border-zinc-200 bg-amber-50/50 p-4 text-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-medium text-zinc-900">Order hold</h2>
              {countdown && (
                <span className="font-mono text-sm text-amber-900">
                  Expires in {countdown}
                </span>
              )}
            </div>
            <p className="text-sm text-zinc-700">
              Prices are locked per ticket row. Complete attendees and payment
              before expiry or inventory is released.
            </p>
          </section>

          <section className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4 text-zinc-900 shadow-sm">
            <h2 className="font-medium text-zinc-900">2. Attendee details (per ticket)</h2>
            <div className="space-y-4">
              {order.tickets.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-col gap-2 rounded border border-zinc-100 p-3"
                >
                  <div className="text-sm text-zinc-600">
                    {t.tier.name} · locked {formatMoney(t.unitPriceLockedPaise)}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      className="min-w-0 w-full rounded border px-2 py-1 text-sm"
                      placeholder="Full name"
                      value={t.attendeeName ?? ""}
                      onChange={(e) =>
                        updateAttendee(t.id, "name", e.target.value)
                      }
                    />
                    <input
                      className="min-w-0 w-full rounded border px-2 py-1 text-sm"
                      placeholder="Email"
                      type="email"
                      value={t.attendeeEmail ?? ""}
                      onChange={(e) =>
                        updateAttendee(t.id, "email", e.target.value)
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
            {!allAttendeesValid && (
              <p className="text-sm text-amber-900">
                Enter every attendee name and email before paying.
              </p>
            )}
          </section>

          <section className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4 text-zinc-900 shadow-sm">
            <h2 className="font-medium text-zinc-900">3. Promo code</h2>
            <div className="flex flex-wrap gap-2">
              <input
                className="flex-1 rounded border px-2 py-1 text-sm"
                value={promo}
                onChange={(e) => setPromo(e.target.value.toUpperCase())}
                placeholder="EARLY15"
              />
              <button
                type="button"
                onClick={applyPromo}
                className="rounded border border-zinc-300 px-3 py-1 text-sm"
              >
                Apply
              </button>
            </div>
            {promoMsg && (
              <p className="text-sm text-zinc-700">{promoMsg}</p>
            )}
            {promoPreview && promo.trim() && (
              <div>
                <p
                  className={`text-sm ${promoPreview.ok ? "text-green-800" : "text-red-800"}`}
                >
                  {promoPreview.ok
                    ? `Preview: ${formatMoney(promoPreview.discountPaise)} off eligible lines.`
                    : promoPreview.error}
                </p>
                <PromoLineDetailList preview={promoPreview} />
              </div>
            )}
          </section>

          <section className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-zinc-900">
            <h2 className="font-medium text-zinc-900">Price breakdown</h2>
            <ul className="text-sm">
              {order.tickets.map((t) => (
                <li
                  key={t.id}
                  className="border-b border-zinc-100 py-2 last:border-b-0"
                >
                  <div className="flex justify-between font-medium">
                    <span>{t.tier.name}</span>
                    <span>{formatMoney(t.unitPriceLockedPaise)} unit</span>
                  </div>
                  <div className="flex justify-between text-zinc-600">
                    <span>Discount allocated</span>
                    <span>-{formatMoney(t.allocatedDiscountPaise)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Net (pre-tax)</span>
                    <span>{formatMoney(t.netLinePaise)}</span>
                  </div>
                  <div className="flex justify-between text-zinc-600">
                    <span>GST share</span>
                    <span>{formatMoney(t.gstSharePaise)}</span>
                  </div>
                </li>
              ))}
              <li className="flex justify-between border-t border-zinc-200 pt-2">
                <span>Subtotal</span>
                <span>{formatMoney(order.subtotalPaise)}</span>
              </li>
              <li className="flex justify-between text-green-800">
                <span>Discount</span>
                <span>-{formatMoney(order.discountPaise)}</span>
              </li>
              <li className="flex justify-between">
                <span>Taxable (after discount)</span>
                <span>{formatMoney(order.taxablePaise)}</span>
              </li>
              <li className="flex justify-between">
                <span>GST ({Math.round(gstRate * 100)}%)</span>
                <span>{formatMoney(order.gstPaise)}</span>
              </li>
              <li className="flex justify-between font-semibold">
                <span>Total</span>
                <span>{formatMoney(order.totalPaise)}</span>
              </li>
            </ul>
          </section>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={
                payLoading ||
                (expiresMs != null && expiresMs <= 0) ||
                !allAttendeesValid
              }
              onClick={pay}
              className="rounded bg-emerald-700 px-4 py-2 text-white disabled:opacity-40"
            >
              {payLoading ? "Processing payment…" : "Pay (simulated, ~2s)"}
            </button>
            <p className="text-sm text-zinc-600">
              ~80% success rate; retry on failure.
            </p>
          </div>
        </>
      )}

      {order && order.status === "paid" && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
          <p className="font-medium text-emerald-900">Payment successful</p>
          <Link
            className="text-sm underline"
            href={`/orders/${order.id}?userId=${encodeURIComponent(USER_ID)}`}
          >
            View order &amp; cancel individual tickets
          </Link>
        </div>
      )}

      {err && (
        <p className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {err}
        </p>
      )}
    </div>
  );
}
