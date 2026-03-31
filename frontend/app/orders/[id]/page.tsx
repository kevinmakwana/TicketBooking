import { notFound } from "next/navigation";
import { OrderDetailClient } from "./order-detail";
import { apiGet } from "@/lib/api";

type OrderDetail = Parameters<typeof OrderDetailClient>[0]["order"];

/** Always fetch fresh order (paid status, refunds). */
export const dynamic = "force-dynamic";

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ userId?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const raw = sp.userId;
  /** Empty ?userId= breaks cancel (API requires userId); default matches checkout USER_ID. */
  const userId =
    typeof raw === "string" && raw.trim() !== "" ? raw.trim() : "demo-user";
  try {
    const { order } = await apiGet<{ order: OrderDetail }>(
      `/api/orders/${id}?userId=${encodeURIComponent(userId)}`
    );
    return <OrderDetailClient order={order} userId={userId} />;
  } catch {
    notFound();
  }
}
