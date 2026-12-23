import { createFileRoute } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { EmptyGrove, Skeletons } from "@/components/brand";
import { PostList, StoryRail } from "@/components/feed";
import { useCreate } from "@/lib/social/create-store";
import { listFeed, listSuggestions, setFollow } from "@/lib/social/server";
import type { FeedTab } from "@/lib/social/types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { messageOf, Avatar } from "@/components/brand";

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
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-5 lg:grid-cols-[minmax(0,36rem)_17rem]">
      <div className="space-y-4">
        <StoryRail />
        <button type="button" className="grove flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => openCreate("post")}>
          <span className="grid h-11 w-11 place-items-center rounded-full bg-moss-soft font-display text-xl text-moss">£</span>
          <span>
            <span className="block font-semibold">Plant something</span>
            <span className="text-sm text-muted">A note, a picture, a poll, a reel.</span>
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
            body="Nothing here belongs to a demo account. Plant the first post, or invite someone else to grow beside you."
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
      <aside className="hidden space-y-4 lg:block">
        <Suggestions />
        <Link to="/ai" className="grove block overflow-hidden">
          <div className="story-ink p-4">
            <p className="text-sm uppercase tracking-wide text-gold">AI Space</p>
            <p className="mt-1 font-display text-2xl">A quiet companion for captions, ideas, and rewrites.</p>
          </div>
        </Link>
      </aside>
    </div>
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
