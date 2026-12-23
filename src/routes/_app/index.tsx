import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Clapperboard, MessageCircle, Store, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, EmptyGrove, messageOf, Skeletons, timeAgo } from "@/components/brand";
import { PostList, StoryRail } from "@/components/feed";
import { useCreate } from "@/lib/social/create-store";
import { getMe, listEvents, listFeed, listGroups, listRelations, listSuggestions, listThreads, setFollow } from "@/lib/social/server";
import type { FeedTab } from "@/lib/social/types";

export const Route = createFileRoute("/_app/")({ component: HomePage });

const TABS: { id: FeedTab; label: string }[] = [
  { id: "foryou", label: "For you" },
  { id: "following", label: "Following" },
  { id: "friends", label: "Friends" },
  { id: "communities", label: "Groves" },
];

function HomePage() {
  const [tab, setTab] = useState<FeedTab>("foryou");
  const openCreate = useCreate((state) => state.openCreate);
  const feed = useInfiniteQuery({
    queryKey: ["feed", tab],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => listFeed({ data: { tab, cursor: pageParam } }),
    getNextPageParam: (last) => last.nextCursor,
  });
  const posts = feed.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-6xl gap-6 px-4 py-5 lg:grid-cols-[minmax(0,40rem)_minmax(0,20rem)]">
      <div className="min-w-0 space-y-4">
        <header className="px-1">
          <p className="kicker">One grove</p>
          <h1 className="font-display text-3xl leading-tight sm:text-4xl">Pictures, people, and the notes between you.</h1>
          <p className="mt-1 max-w-xl text-sm text-muted">A visual feed, a circle of friends, and private messages. No ads. Nothing borrowed from another brand.</p>
        </header>
        <StoryRail />
        <Lanes />
        <button type="button" className="grove flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => openCreate("post")}>
          <span className="grid h-11 w-11 place-items-center rounded-full bg-moss-soft font-display text-xl text-moss">£</span>
          <span>
            <span className="block font-semibold">Plant something</span>
            <span className="text-sm text-muted">A picture, a note, a poll, or a short film.</span>
          </span>
        </button>
        <div className="flex gap-2 overflow-x-auto">
          {TABS.map((item) => (
            <button key={item.id} type="button" className={`btn shrink-0 ${tab === item.id ? "btn-moss" : "btn-ghost"}`} onClick={() => setTab(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        {feed.isLoading ? <Skeletons /> : null}
        {feed.isError ? <p className="text-danger">{messageOf(feed.error)}</p> : null}
        {!feed.isLoading && posts.length === 0 ? (
          <EmptyGrove
            title="The grove is quiet."
            body="Nothing here belongs to a demo account. Plant the first picture, or invite someone to walk beside you."
          />
        ) : (
          <PostList posts={posts} />
        )}
        {feed.hasNextPage ? (
          <button type="button" className="btn btn-ghost w-full" onClick={() => void feed.fetchNextPage()} disabled={feed.isFetchingNextPage}>
            {feed.isFetchingNextPage ? "Loading…" : "Show more"}
          </button>
        ) : null}
      </div>
      <aside className="min-w-0 space-y-4">
        <Whispers />
        <Circle />
        <Gatherings />
        <Groves />
        <Suggestions />
        <Link to="/ai" className="grove block overflow-hidden">
          <div className="story-ink p-4">
            <p className="kicker">£pYAI</p>
            <p className="mt-2 font-display text-2xl text-on-photo">A quiet companion for captions, ideas, and rewrites.</p>
          </div>
        </Link>
      </aside>
    </div>
  );
}

function Lanes() {
  return (
    <div className="flex max-w-full gap-2 overflow-x-auto pb-1">
      <Link to="/reels" className="lane">
        <Clapperboard className="size-4 text-clay" />
        <strong>Reels</strong>
        <span className="text-xs text-muted">Short films</span>
      </Link>
      <Link to="/messages" className="lane">
        <MessageCircle className="size-4 text-moss" />
        <strong>Whispers</strong>
        <span className="text-xs text-muted">Private notes</span>
      </Link>
      <Link to="/groups" className="lane">
        <Users className="size-4 text-gold" />
        <strong>Groves</strong>
        <span className="text-xs text-muted">Communities</span>
      </Link>
      <Link to="/events" className="lane">
        <CalendarDays className="size-4 text-clay" />
        <strong>Gatherings</strong>
        <span className="text-xs text-muted">Who is going</span>
      </Link>
      <Link to="/market" className="lane">
        <Store className="size-4 text-moss" />
        <strong>Market</strong>
        <span className="text-xs text-muted">Things for sale</span>
      </Link>
    </div>
  );
}

function Whispers() {
  const threads = useQuery({ queryKey: ["threads"], queryFn: () => listThreads(), refetchInterval: 15000 });
  const items = threads.data?.slice(0, 4) ?? [];
  return (
    <section className="grove p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl">Whispers</h2>
        <Link to="/messages" className="text-sm font-semibold text-moss">Open</Link>
      </div>
      {items.length === 0 ? <p className="mt-2 text-sm text-muted">No private notes yet. Open a profile and write to one person.</p> : null}
      <ul className="mt-3 space-y-3">
        {items.map((thread) => (
          <li key={thread.id}>
            <Link to="/messages/$conversationId" params={{ conversationId: thread.id }} className="flex items-center gap-2">
              <Avatar src={thread.peer?.avatarUrl ?? null} name={thread.title} className="h-9 w-9" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{thread.title}</span>
                <span className="block truncate text-xs text-muted">{thread.lastBody || "Say hello"}</span>
              </span>
              {thread.unread > 0 ? <span className="rounded-full bg-clay px-2 py-0.5 text-xs text-clay-ink tabular-nums">{thread.unread}</span> : <span className="text-xs text-muted">{thread.lastAt ? timeAgo(thread.lastAt) : ""}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Circle() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => getMe() });
  const friends = useQuery({
    queryKey: ["relations", me.data?.username, "friends"],
    enabled: Boolean(me.data?.username),
    queryFn: () => listRelations({ data: { username: me.data!.username, kind: "friends" } }),
  });
  const people = friends.data?.slice(0, 6) ?? [];
  return (
    <section className="grove p-4">
      <h2 className="font-display text-xl">Your circle</h2>
      {people.length === 0 ? <p className="mt-2 text-sm text-muted">Friends show up here after a request is accepted. Following is separate from friendship.</p> : null}
      <ul className="mt-3 flex flex-wrap gap-3">
        {people.map((person) => (
          <li key={person.userId}>
            <Link to="/u/$username" params={{ username: person.username }} className="block w-16 text-center">
              <Avatar src={person.avatarUrl} name={person.displayName} className="mx-auto h-12 w-12" />
              <span className="mt-1 block truncate text-xs">{person.displayName.split(" ")[0]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Gatherings() {
  const events = useQuery({ queryKey: ["events"], queryFn: () => listEvents() });
  const soon = events.data?.slice(0, 2) ?? [];
  return (
    <section className="grove p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl">Gatherings</h2>
        <Link to="/events" className="text-sm font-semibold text-moss">All</Link>
      </div>
      {soon.length === 0 ? <p className="mt-2 text-sm text-muted">No plans yet. A walk, a show, a studio night.</p> : null}
      <ul className="mt-3 space-y-3">
        {soon.map((event) => (
          <li key={event.id}>
            <p className="font-semibold">{event.title}</p>
            <p className="text-xs text-muted">{event.place || "Somewhere quiet"} · {event.going} going</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Groves() {
  const groups = useQuery({ queryKey: ["groups"], queryFn: () => listGroups() });
  const items = groups.data?.slice(0, 3) ?? [];
  return (
    <section className="grove p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl">Groves</h2>
        <Link to="/groups" className="text-sm font-semibold text-moss">All</Link>
      </div>
      {items.length === 0 ? <p className="mt-2 text-sm text-muted">Communities live here. Start one for a craft, a street, a studio.</p> : null}
      <ul className="mt-3 space-y-2">
        {items.map((group) => (
          <li key={group.id}>
            <Link to="/groups/$slug" params={{ slug: group.slug }} className="block">
              <span className="font-semibold">{group.name}</span>
              <span className="block text-xs text-muted">{group.memberCount} members · {group.privacy}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Suggestions() {
  const qc = useQueryClient();
  const people = useQuery({ queryKey: ["suggestions"], queryFn: () => listSuggestions() });
  const follow = useMutation({
    mutationFn: (userId: string) => setFollow({ data: { userId, on: true } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["suggestions"] });
      await qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  if (!people.data?.length) return null;
  return (
    <section className="grove p-4">
      <h2 className="font-display text-xl">Walk with</h2>
      <ul className="mt-3 space-y-3">
        {people.data.map((person) => (
          <li key={person.userId} className="flex items-center gap-2">
            <Link to="/u/$username" params={{ username: person.username }}>
              <Avatar src={person.avatarUrl} name={person.displayName} className="h-10 w-10" />
            </Link>
            <div className="min-w-0 flex-1">
              <Link to="/u/$username" params={{ username: person.username }} className="block truncate font-semibold">
                {person.displayName}
              </Link>
              <p className="truncate text-sm text-muted">@{person.username}</p>
            </div>
            <button type="button" className="btn btn-ghost px-3" onClick={() => follow.mutate(person.userId)}>Follow</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
