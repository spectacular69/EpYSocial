import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Avatar, EmptyGrove, messageOf } from "@/components/brand";
import { PostList } from "@/components/feed";
import { searchAll, setFollow } from "@/lib/social/server";
import type { Profile } from "@/lib/social/types";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/explore")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : "",
    focus: search.focus === "1" ? "1" : "",
  }),
  component: ExplorePage,
});

function unique<T>(items: T[], key: (item: T) => string) {
  const seen = new Set<string>();
  const next: T[] = [];
  for (const item of items) {
    const id = key(item);
    if (seen.has(id)) continue;
    seen.add(id);
    next.push(item);
  }
  return next;
}

function ExplorePage() {
  const { q: initial, focus } = Route.useSearch();
  const [q, setQ] = useState(initial);
  const [kind, setKind] = useState("all");
  useEffect(() => setQ(initial), [initial]);
  useEffect(() => {
    if (focus !== "1") return;
    document.getElementById("grove-search")?.focus();
  }, [focus]);
  const results = useInfiniteQuery({
    queryKey: ["explore", q, kind],
    initialPageParam: "",
    queryFn: ({ pageParam }) => searchAll({ data: { q, kind, cursor: pageParam } }),
    getNextPageParam: (last) => last.next ?? undefined,
    staleTime: 0,
    refetchInterval: 20000,
  });
  const pages = results.data?.pages ?? [];
  const people = unique(pages.flatMap((page) => page.people), (person) => person.userId);
  const posts = unique(pages.flatMap((page) => page.posts), (post) => post.id);
  const groups = unique(pages.flatMap((page) => page.groups), (group) => group.id);
  const reels = unique(pages.flatMap((page) => page.reels), (reel) => reel.id);
  const events = unique(pages.flatMap((page) => page.events), (event) => event.id);
  const listings = unique(pages.flatMap((page) => page.listings), (listing) => listing.id);
  const empty = people.length + posts.length + groups.length + reels.length + events.length + listings.length === 0;
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-5">
      <h1 className="font-display text-4xl">Explore</h1>
      <input id="grove-search" className="field" placeholder="People, posts, groves, reels" value={q} onChange={(event) => setQ(event.target.value)} />
      <div className="flex gap-2 overflow-x-auto">
        {["all", "people", "posts", "groups", "reels"].map((item) => (
          <button key={item} type="button" className={`btn shrink-0 capitalize ${kind === item ? "btn-moss" : "btn-ghost"}`} onClick={() => setKind(item)}>
            {item}
          </button>
        ))}
      </div>
      {results.isLoading ? <p className="text-muted">Gathering the grove…</p> : null}
      {results.isError ? <p className="text-danger">{messageOf(results.error)}</p> : null}
      {!results.isLoading && empty && q.trim() ? (
        <EmptyGrove title="Nothing matches that yet." body="Try another name, word, or grove. All still reads the whole public grove." />
      ) : null}
      {!results.isLoading && empty && !q.trim() ? (
        <p className="text-muted">Nothing public is in the grove yet.</p>
      ) : null}
      {people.length ? (
        <section className="space-y-2">
          <h2 className="font-semibold">People</h2>
          {people.map((person) => (
            <PersonRow key={person.userId} person={person} />
          ))}
        </section>
      ) : null}
      {groups.length ? (
        <section className="space-y-2">
          <h2 className="font-semibold">Groves</h2>
          {groups.map((group) => (
            <Link key={group.id} to="/groups/$slug" params={{ slug: group.slug }} className="grove block p-4">
              {group.coverUrl ? <img src={group.coverUrl} alt="" className="mb-3 h-28 w-full rounded-2xl object-cover" /> : null}
              <span className="font-semibold">{group.name}</span>
              {group.description ? <span className="mt-1 block text-sm text-muted">{group.description}</span> : null}
              <span className="mt-1 block text-sm text-muted">{group.memberCount} members · {group.privacy}</span>
            </Link>
          ))}
        </section>
      ) : null}
      {reels.length ? (
        <section>
          <h2 className="mb-2 font-semibold">Reels</h2>
          <ul className="space-y-2">
            {reels.map((reel) => (
              <li key={reel.id}>
                <Link to="/reels" className="grove block p-3 text-sm">
                  <span className="font-semibold">@{reel.username}</span>
                  <span className="mt-1 block">{reel.caption || "A short video"}</span>
                  <span className="mt-1 block text-xs text-muted">{reel.likeCount} likes · {reel.commentCount} comments</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {events.length ? (
        <section className="space-y-2">
          <h2 className="font-semibold">Gatherings</h2>
          {events.map((event) => (
            <Link key={event.id} to="/events" className="grove block p-4">
              <span className="font-semibold">{event.title}</span>
              <span className="mt-1 block text-sm text-muted">{event.hostName} · {event.place || "Somewhere in the grove"}</span>
            </Link>
          ))}
        </section>
      ) : null}
      {listings.length ? (
        <section className="space-y-2">
          <h2 className="font-semibold">Market</h2>
          {listings.map((listing) => (
            <Link key={listing.id} to="/market" className="grove block p-4">
              <span className="font-semibold">{listing.title}</span>
              <span className="mt-1 block text-sm text-muted">@{listing.sellerUsername}</span>
            </Link>
          ))}
        </section>
      ) : null}
      {posts.length ? <PostList posts={posts} /> : null}
      {results.hasNextPage ? (
        <button type="button" className="btn btn-ghost w-full" onClick={() => void results.fetchNextPage()} disabled={results.isFetchingNextPage}>
          {results.isFetchingNextPage ? "Loading…" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}

function PersonRow({ person }: { person: Profile }) {
  const qc = useQueryClient();
  const follow = useMutation({
    mutationFn: () => setFollow({ data: { userId: person.userId, on: !person.isFollowing } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["explore"] });
      await qc.invalidateQueries({ queryKey: ["profile", person.username] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <div className="grove flex items-center gap-3 p-3">
      <Link to="/u/$username" params={{ username: person.username }} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar src={person.avatarUrl} name={person.displayName} />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{person.displayName}</span>
          <span className="block truncate text-sm text-muted">@{person.username}</span>
        </span>
      </Link>
      {person.isMe ? null : (
        <button type="button" className="btn btn-primary shrink-0" onClick={() => follow.mutate()} disabled={follow.isPending}>
          {person.isFollowing ? "Following" : "Follow"}
        </button>
      )}
    </div>
  );
}
