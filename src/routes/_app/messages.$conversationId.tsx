import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { messageOf, timeAgo } from "@/components/brand";
import { deleteMessage, listMessages, sendMessage } from "@/lib/social/server";

export const Route = createFileRoute("/_app/messages/$conversationId")({ component: ThreadPage });

function ThreadPage() {
  const { conversationId } = Route.useParams();
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const messages = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: () => listMessages({ data: { id: conversationId } }),
    refetchInterval: 3000,
  });
  const send = useMutation({
    mutationFn: () => sendMessage({ data: { id: conversationId, body } }),
    onSuccess: async () => {
      setBody("");
      await qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      await qc.invalidateQueries({ queryKey: ["threads"] });
      await qc.invalidateQueries({ queryKey: ["badges"] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteMessage({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["messages", conversationId] }),
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-xl flex-col px-4 py-4">
      <Link to="/messages" className="text-sm font-semibold text-moss">All messages</Link>
      <div className="mt-3 flex-1 space-y-2">
        {messages.isLoading ? <p className="text-muted">Loading messages…</p> : null}
        {messages.isError ? <p className="text-danger">{messageOf(messages.error)}</p> : null}
        {messages.data?.map((message) => (
          <div key={message.id} className={`flex ${message.mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-2xl px-3 py-2 ${message.mine ? "bg-clay text-clay-ink" : "bg-card border border-line"}`}>
              {!message.mine ? <p className="text-xs font-semibold">{message.senderName}</p> : null}
              <p className="whitespace-pre-wrap">{message.body}</p>
              <p className={`mt-1 text-xs ${message.mine ? "text-clay-ink/80" : "text-muted"}`}>{timeAgo(message.createdAt)}</p>
              {message.mine ? (
                <button type="button" className="text-xs underline" onClick={() => remove.mutate(message.id)}>Remove</button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
      <form className="sticky bottom-20 mt-3 flex gap-2 md:bottom-4" onSubmit={(event) => { event.preventDefault(); if (body.trim()) send.mutate(); }}>
        <textarea className="field min-h-11 flex-1" rows={1} value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write a private note" />
        <button className="btn btn-primary" disabled={send.isPending || !body.trim()}>Send</button>
      </form>
    </div>
  );
}
