import { CheckoutClient, type EventPayload } from "./checkout-client";
import { apiGet } from "@/lib/api";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const initial = await apiGet<EventPayload>(`/api/events/${id}`);
  return <CheckoutClient initial={initial} />;
}
