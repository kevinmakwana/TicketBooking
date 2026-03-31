"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  LAST_ORDER_STORAGE_KEY,
  type LastOrderPayload,
} from "@/lib/lastOrder";

export function OrdersSidebar() {
  const [last, setLast] = useState<LastOrderPayload | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(LAST_ORDER_STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw) as LastOrderPayload;
      if (p?.orderId && p?.userId) setLast(p);
    } catch {
      /* ignore */
    }
  }, []);

  return (
    <aside
      className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm lg:sticky lg:top-8"
      aria-label="Orders"
    >
      <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
        Orders
      </h2>
      <p className="mt-1 text-xs text-zinc-600">
        Demo user orders (saved in this browser after payment).
      </p>
      <div className="mt-4 border-t border-zinc-100 pt-4">
        {last ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 p-3 text-zinc-900">
            <p className="text-xs font-medium text-emerald-900">Recent order</p>
            <p className="mt-1 text-sm leading-snug text-zinc-800">
              {last.eventTitle}
            </p>
            <Link
              className="mt-2 inline-block text-sm font-medium text-emerald-900 underline decoration-emerald-700/50 underline-offset-2 hover:decoration-emerald-900"
              href={`/orders/${last.orderId}?userId=${encodeURIComponent(last.userId)}`}
            >
              View tickets &amp; cancel seats
            </Link>
          </div>
        ) : (
          <p className="text-sm text-zinc-600">
            No order yet. Complete checkout and pay — your order link will appear
            here for this browser session.
          </p>
        )}
      </div>
    </aside>
  );
}
