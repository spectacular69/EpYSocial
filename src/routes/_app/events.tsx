import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { EmptyGrove, messageOf, timeAgo } from "@/components/brand";
import { useCreate } from "@/lib/social/create-store";
import { listEvents, rsvpEvent } from "@/lib/social/server";

export const Route = createFileRoute("/_app/events")({ component: EventsPage });

function EventsPage() {
  const openCreate = useCreate((state) => state.openCreate);
  const qc = useQueryClient();
  const events = useQuery({ queryKey: ["events"], queryFn: () => listEvents() });
  const rsvp = useMutation({
    mutationFn: (input: { id: string; status: "going" | "interested" | "none" }) => rsvpEvent({ data: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["events"] }),
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
      <div className="flex items-end justify-between">
        <h1 className="font-display text-4xl">Gatherings</h1>
        <button type="button" className="btn btn-primary" onClick={() => openCreate("event")}>Plan one</button>
      </div>
      {events.isLoading ? <p className="text-muted">Loading gatherings…</p> : null}
      {events.data?.length === 0 ? <EmptyGrove title="The calendar is clear." body="Plan a walk, a show, a studio night. Friends can say they're going." /> : null}
      <ul className="space-y-3">
        {events.data?.map((event) => (
          <li key={event.id} className="grove space-y-2 p-4">
            <p className="text-sm text-muted">{new Date(event.startsAt).toLocaleString()} · {timeAgo(event.startsAt)}</p>
            <h2 className="font-display text-2xl">{event.title}</h2>
            <p className="text-sm">{event.place}</p>
            <p className="text-sm text-muted">{event.details}</p>
            <p className="text-sm tabular-nums">{event.going} going · {event.interested} interested · {event.hostName}</p>
            <div className="flex gap-2">
              <button type="button" className={`btn ${event.mine === "going" ? "btn-moss" : "btn-ghost"}`} onClick={() => rsvp.mutate({ id: event.id, status: event.mine === "going" ? "none" : "going" })}>Going</button>
              <button type="button" className={`btn ${event.mine === "interested" ? "btn-moss" : "btn-ghost"}`} onClick={() => rsvp.mutate({ id: event.id, status: event.mine === "interested" ? "none" : "interested" })}>Interested</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
