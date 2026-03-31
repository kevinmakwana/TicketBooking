import Link from "next/link";
import { OrdersSidebar } from "./orders-sidebar";
import { apiGet } from "@/lib/api";

type EventsResponse = {
  events: Array<{
    id: string;
    title: string;
    host: { name: string };
    tiers: unknown[];
  }>;
};

export default async function Home() {
  let events: EventsResponse["events"] = [];
  let loadError: string | null = null;
  try {
    const res = await apiGet<EventsResponse>("/api/events");
    events = res.events ?? [];
  } catch (e) {
    loadError = e instanceof Error ? e.message : String(e);
  }

  return (
    <main className="mx-auto min-h-full max-w-6xl bg-zinc-50 p-6 sm:p-8">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-10">
        <div className="min-w-0 space-y-6">
          <div>
            <p className="text-sm uppercase tracking-wide text-zinc-600">Hopp</p>
            <h1 className="text-2xl font-semibold text-zinc-950">Events</h1>
            <p className="text-sm text-zinc-800">
              Pick an event to run the checkout demo (dynamic pricing, promo,
              payment simulation, partial cancellation).
            </p>
          </div>
          {loadError ? (
            <div
              className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
              role="alert"
            >
              <p className="font-medium">Could not load events from the API.</p>
              <p className="mt-2 whitespace-pre-wrap break-words text-amber-900/90">
                {loadError}
              </p>
              <p className="mt-3 text-amber-900/80">
                If the database was migrated to paise columns, restart the API after{" "}
                <code className="rounded bg-amber-100/80 px-1 py-0.5 font-mono text-xs">
                  cd backend &amp;&amp; npx prisma generate
                </code>
                . With Docker:{" "}
                <code className="rounded bg-amber-100/80 px-1 py-0.5 font-mono text-xs">
                  docker compose up --build
                </code>
                .
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {events.map((e) => (
                <li key={e.id}>
                  <Link
                    href={`/events/${e.id}/checkout`}
                    className="block rounded-lg border border-zinc-300 bg-white p-4 text-zinc-950 shadow-md transition hover:border-zinc-400 hover:shadow-lg"
                  >
                    <div className="font-semibold text-zinc-950">{e.title}</div>
                    <div className="mt-1 text-sm text-zinc-800">
                      {e.host.name} · {e.tiers.length} tiers
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <OrdersSidebar />
      </div>
    </main>
  );
}
