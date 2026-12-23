import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Avatar, EmptyGrove, timeAgo } from "@/components/brand";
import { isActive } from "@/lib/social/chat";
import { listThreads, pollCall } from "@/lib/social/server";

export const Route = createFileRoute("/_app/messages")({ component: MessagesPage });

function MessagesPage() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const [query, setQuery] = useState("");
  const threads = useQuery({ queryKey: ["threads"], queryFn: () => listThreads(), refetchInterval: 4000 });
  const incoming = useQuery({
    queryKey: ["incoming-call"],
    queryFn: () => pollCall({ data: { conversationId: "" } }),
    refetchInterval: 4000,
  });
  const needle = query.trim().toLowerCase();
  const rows = (threads.data ?? []).filter((thread) => {
    if (!needle) return true;
    return thread.title.toLowerCase().includes(needle) || thread.lastBody.toLowerCase().includes(needle);
  });
  const call = incoming.data?.call;
  if (path.startsWith("/messages/")) return <Outlet />;
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
      <header>
        <p className="kicker">Private</p>
        <h1 className="font-display text-4xl">Whispers</h1>
        <p className="mt-1 text-sm text-muted">A conversation belongs to the people in it. No ads, no public feed.</p>
      </header>
      <input className="field" value={query} placeholder="Search conversations" onChange={(event) => setQuery(event.target.value)} />
      {call && !call.mine ? (
        <Link to="/messages/$conversationId" params={{ conversationId: call.conversationId }} className="grove block p-3">
          <span className="font-semibold">{call.callerName} is calling</span>
          <span className="mt-1 block text-sm text-muted">{call.kind === "video" ? "Video call" : "Audio call"} · open to answer</span>
        </Link>
      ) : null}
      {threads.isLoading ? <p className="text-muted">Loading messages…</p> : null}
      {threads.data?.length === 0 ? (
        <EmptyGrove title="No conversations yet." body="Open someone's profile and send a note. Only the two of you can read it." />
      ) : null}
      {threads.data && threads.data.length > 0 && rows.length === 0 ? <p className="text-sm text-muted">No conversation matches that search.</p> : null}
      <ul className="space-y-2">
        {rows.map((thread) => (
          <li key={thread.id}>
            <Link to="/messages/$conversationId" params={{ conversationId: thread.id }} className="grove flex items-center gap-3 p-3">
              <span className="relative">
                <Avatar src={thread.peer?.avatarUrl ?? null} name={thread.title} />
                {isActive(thread.peerSeenAt) ? <span className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-moss ring-2 ring-card" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{thread.title}</span>
                  <span className="text-xs text-muted">{thread.lastAt ? timeAgo(thread.lastAt) : ""}</span>
                </span>
                <span className="block truncate text-sm text-muted">{thread.peerTyping ? "Typing…" : thread.lastBody || "Say hello"}</span>
              </span>
              {thread.unread > 0 ? <span className="rounded-full bg-clay px-2 py-0.5 text-xs text-clay-ink tabular-nums">{thread.unread}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
