import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Avatar, EmptyGrove, timeAgo } from "@/components/brand";
import { listThreads } from "@/lib/social/server";

export const Route = createFileRoute("/_app/messages")({ component: MessagesPage });

function MessagesPage() {
  const threads = useQuery({ queryKey: ["threads"], queryFn: () => listThreads(), refetchInterval: 4000 });
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
      <header>
        <p className="kicker">Private</p>
        <h1 className="font-display text-4xl">Whispers</h1>
        <p className="mt-1 text-sm text-muted">A conversation belongs to the people in it. No ads, no public feed.</p>
      </header>
      {threads.isLoading ? <p className="text-muted">Loading messages…</p> : null}
      {threads.data?.length === 0 ? (
        <EmptyGrove title="No conversations yet." body="Open someone's profile and send a note. Only the two of you can read it." />
      ) : null}
      <ul className="space-y-2">
        {threads.data?.map((thread) => (
          <li key={thread.id}>
            <Link to="/messages/$conversationId" params={{ conversationId: thread.id }} className="grove flex items-center gap-3 p-3">
              <Avatar src={thread.peer?.avatarUrl ?? null} name={thread.title} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{thread.title}</span>
                  <span className="text-xs text-muted">{thread.lastAt ? timeAgo(thread.lastAt) : ""}</span>
                </span>
                <span className="block truncate text-sm text-muted">{thread.lastBody || "Say hello"}</span>
              </span>
              {thread.unread > 0 ? <span className="rounded-full bg-clay px-2 py-0.5 text-xs text-clay-ink tabular-nums">{thread.unread}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
