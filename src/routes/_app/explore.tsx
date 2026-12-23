import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Avatar, EmptyGrove } from "@/components/brand";
import { PostList } from "@/components/feed";
import { searchAll } from "@/lib/social/server";

export const Route = createFileRoute("/_app/explore")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" ? search.q : "",
    focus: search.focus === "1" ? "1" : "",
  }),
  component: ExplorePage,
});

function ExplorePage() {
  const { q: initial, focus } = Route.useSearch();
  const [q, setQ] = useState(initial);
  const [kind, setKind] = useState("all");
  useEffect(() => setQ(initial), [initial]);
  useEffect(() => {
    if (focus !== "1") return;
    document.getElementById("grove-search")?.focus();
  }, [focus]);
  const results = useQuery({
    queryKey: ["search", q, kind],
    queryFn: () => searchAll({ data: { q, kind } }),
    enabled: q.trim().length > 0,
  });
  const empty = !results.data || (
    results.data.people.length + results.data.posts.length + results.data.groups.length + results.data.reels.length === 0
  );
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
      {!q.trim() ? (
        <EmptyGrove title="Look for a name, a word, a grove." body="Search reads the real accounts and posts already in £pY Social. A new grove starts empty." />
      ) : null}
      {results.isLoading ? <p className="text-muted">Searching…</p> : null}
      {q.trim() && results.data && empty ? <p className="text-muted">Nothing matches that yet.</p> : null}
      {results.data?.people.length ? (
        <section className="space-y-2">
          <h2 className="font-semibold">People</h2>
          {results.data.people.map((person) => (
            <Link key={person.userId} to="/u/$username" params={{ username: person.username }} className="grove flex items-center gap-3 p-3">
              <Avatar src={person.avatarUrl} name={person.displayName} />
              <span>
                <span className="block font-semibold">{person.displayName}</span>
                <span className="text-sm text-muted">@{person.username}</span>
              </span>
            </Link>
          ))}
        </section>
      ) : null}
      {results.data?.groups.length ? (
        <section className="space-y-2">
          <h2 className="font-semibold">Groves</h2>
          {results.data.groups.map((group) => (
            <Link key={group.id} to="/groups/$slug" params={{ slug: group.slug }} className="grove block p-4">
              <span className="font-semibold">{group.name}</span>
              <span className="mt-1 block text-sm text-muted">{group.memberCount} members · {group.privacy}</span>
            </Link>
          ))}
        </section>
      ) : null}
      {results.data?.reels.length ? (
        <section>
          <h2 className="mb-2 font-semibold">Reels</h2>
          <Link to="/reels" className="text-sm font-semibold text-moss">Open the reel path</Link>
          <ul className="mt-2 space-y-2">
            {results.data.reels.map((reel) => (
              <li key={reel.id} className="grove p-3 text-sm">
                <span className="font-semibold">@{reel.username}</span> {reel.caption || "A short video"}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {results.data?.posts.length ? <PostList posts={results.data.posts} /> : null}
    </div>
  );
}
