/**
 * Pure helpers for checkout session restore (tested without React).
 */

type TicketWithAttendee = {
  id: string;
  attendeeName: string | null;
  attendeeEmail: string | null;
};

export function mergeDraftAttendees<T extends { tickets: TicketWithAttendee[] }>(
  o: T,
  draft: Record<string, { name: string; email: string }> | undefined
): T {
  if (!draft || Object.keys(draft).length === 0) return o;
  return {
    ...o,
    tickets: o.tickets.map((t) => {
      const d = draft[t.id];
      if (!d) return t;
      return {
        ...t,
        attendeeName:
          d.name.trim() !== "" ? d.name : (t.attendeeName ?? null),
        attendeeEmail:
          d.email.trim() !== "" ? d.email : (t.attendeeEmail ?? null),
      };
    }),
  };
}
