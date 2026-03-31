"use client";

import Link from "next/link";
import { useState } from "react";
import { apiGet, apiSend } from "@/lib/api";
import { formatMoney } from "@/lib/format";

type Ticket = {
  id: string;
  status: string;
  unitPriceLockedPaise: number;
  netLinePaise: number;
  gstSharePaise: number;
  refundPaise: number | null;
  attendeeName: string | null;
  attendeeEmail: string | null;
  tier: { name: string };
};

type OrderDetail = {
  id: string;
  status: string;
  subtotalPaise: number;
  discountPaise: number;
  gstPaise: number;
  totalPaise: number;
  totalRefundedPaise?: number;
  netRetainedPaise?: number;
  event: { title: string; gstRate: string; currency?: string };
  tickets: Ticket[];
};

export function OrderDetailClient({
  order: initial,
  userId,
}: {
  order: OrderDetail;
  userId: string;
}) {
  const [order, setOrder] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const cancelOne = async (ticketId: string) => {
    setErr(null);
    setMsg(null);
    const uid = userId.trim() !== "" ? userId : "demo-user";
    try {
      const { ticket } = await apiSend<{ ticket: Ticket & { refundPaise: number } }>(
        `/api/orders/${order.id}/tickets/${ticketId}/cancel?userId=${encodeURIComponent(uid)}`,
        "POST",
        {}
      );
      setMsg(`Cancelled · refund ${formatMoney(ticket.refundPaise ?? 0)}`);
      const refreshed = await apiGet<{ order: OrderDetail }>(
        `/api/orders/${order.id}?userId=${encodeURIComponent(uid)}`
      );
      setOrder(refreshed.order);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="mx-auto min-h-full max-w-2xl space-y-6 bg-zinc-50 p-6 text-zinc-950">
      <Link href="/" className="text-sm text-zinc-600 underline">
        ← Events
      </Link>
      <div>
        <h1 className="text-xl font-semibold text-zinc-950">{order.event.title}</h1>
        <p className="text-sm text-zinc-600">Order {order.id}</p>
        <p className="text-sm text-zinc-600">
          Currency {order.event.currency ?? "INR"} · stored amounts are minor units (paise)
        </p>
        <p className="text-sm text-zinc-800">Status: {order.status}</p>
      </div>
      <section>
        <h2 className="font-medium text-zinc-950">Tickets</h2>
        <ul className="mt-2 space-y-2">
          {order.tickets.map((t) => (
            <li
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-zinc-200 bg-white p-3 text-zinc-950"
            >
              <div>
                <div className="font-medium text-zinc-950">{t.tier.name}</div>
                {(t.attendeeName?.trim() || t.attendeeEmail?.trim()) && (
                  <div className="text-xs text-zinc-800">
                    {t.attendeeName?.trim() && (
                      <span className="block">{t.attendeeName.trim()}</span>
                    )}
                    {t.attendeeEmail?.trim() && (
                      <span className="block text-zinc-600">
                        {t.attendeeEmail.trim()}
                      </span>
                    )}
                  </div>
                )}
                <div className="text-xs text-zinc-600">
                  Locked unit {formatMoney(t.unitPriceLockedPaise)} · net{" "}
                  {formatMoney(t.netLinePaise)} + GST {formatMoney(t.gstSharePaise)}
                </div>
                <div className="text-xs text-zinc-700">State: {t.status}</div>
                {t.refundPaise != null && (
                  <div className="text-xs text-green-800">
                    Refunded {formatMoney(t.refundPaise)}
                  </div>
                )}
              </div>
              {t.status === "active" && (
                <button
                  type="button"
                  className="rounded border border-red-200 px-2 py-1 text-sm text-red-800"
                  onClick={() => cancelOne(t.id)}
                >
                  Cancel this ticket
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="text-sm text-zinc-950">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>{formatMoney(order.subtotalPaise)}</span>
        </div>
        <div className="flex justify-between">
          <span>Discount</span>
          <span>-{formatMoney(order.discountPaise)}</span>
        </div>
        <div className="flex justify-between">
          <span>GST</span>
          <span>{formatMoney(order.gstPaise)}</span>
        </div>
        <div className="flex justify-between font-medium text-zinc-950">
          <span>Total charged (original)</span>
          <span>{formatMoney(order.totalPaise)}</span>
        </div>
        <div className="flex justify-between border-t border-zinc-200 pt-2 text-zinc-700">
          <span>Total refunded (sum of cancelled tickets)</span>
          <span>{formatMoney(order.totalRefundedPaise ?? 0)}</span>
        </div>
        <div className="flex justify-between font-medium text-zinc-950">
          <span>Net retained (charged minus refunded)</span>
          <span>{formatMoney(order.netRetainedPaise ?? order.totalPaise)}</span>
        </div>
      </section>
      {msg && <p className="text-sm text-green-800">{msg}</p>}
      {err && <p className="text-sm text-red-800">{err}</p>}
    </div>
  );
}
