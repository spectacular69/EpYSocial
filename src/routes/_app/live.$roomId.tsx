import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { messageOf, timeAgo } from "@/components/brand";
import { endLive, getLive, sendLive } from "@/lib/social/server";

export const Route = createFileRoute("/_app/live/$roomId")({ component: LivePage });

function LivePage() {
  const { roomId } = Route.useParams();
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const room = useQuery({
    queryKey: ["live", roomId],
    queryFn: () => getLive({ data: { id: roomId } }),
    refetchInterval: 2500,
  });
  const me = qc.getQueryData<{ userId: string }>(["me"]);
  const send = useMutation({
    mutationFn: () => sendLive({ data: { id: roomId, body } }),
    onSuccess: async () => {
      setBody("");
      await qc.invalidateQueries({ queryKey: ["live", roomId] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  const end = useMutation({
    mutationFn: () => endLive({ data: { id: roomId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["live", roomId] }),
    onError: (error) => toast.error(messageOf(error)),
  });
  if (room.isLoading) return <main className="grid min-h-dvh place-items-center">Opening the room…</main>;
  if (room.isError || !room.data) return <p className="p-6 text-danger">{messageOf(room.error)}</p>;
  const live = room.data.room;
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col bg-paper px-4 py-4">
      <Link to="/" className="text-sm font-semibold text-moss">Leave room</Link>
      <p className="mt-3 text-xs uppercase tracking-wide text-clay">{live.ended ? "Ended" : "Live room"}</p>
      <h1 className="font-display text-3xl">{live.title}</h1>
      <p className="text-sm text-muted">Hosted by @{live.hostUsername}</p>
      <div className="mt-4 flex-1 space-y-2">
        {room.data.notes.length === 0 ? <p className="text-muted">The room is listening.</p> : null}
        {room.data.notes.map((note) => (
          <p key={note.id} className="text-sm">
            <span className="font-semibold">{note.authorName}</span> {note.body}
            <span className="ml-2 text-xs text-muted">{timeAgo(note.createdAt)}</span>
          </p>
        ))}
      </div>
      {live.ended ? <p className="text-sm text-muted">This room has ended.</p> : (
        <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (body.trim()) send.mutate(); }}>
          <input className="field" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Say something" />
          <button className="btn btn-primary" disabled={send.isPending}>Send</button>
        </form>
      )}
      {me?.userId === live.hostId && !live.ended ? (
        <button type="button" className="btn btn-ghost mt-3" onClick={() => end.mutate()}>End room</button>
      ) : null}
    </main>
  );
}
