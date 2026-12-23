import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { EmptyGrove, messageOf } from "@/components/brand";
import { PostList } from "@/components/feed";
import { listSaved } from "@/lib/social/server";

export const Route = createFileRoute("/_app/saved")({ component: SavedPage });

function SavedPage() {
  const saved = useQuery({ queryKey: ["saved"], queryFn: () => listSaved() });
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
      <h1 className="font-display text-4xl">Saved</h1>
      {saved.isLoading ? <p className="text-muted">Loading saved posts…</p> : null}
      {saved.isError ? <p className="text-danger">{messageOf(saved.error)}</p> : null}
      {saved.data?.items.length === 0 ? <EmptyGrove title="Nothing tucked away." body="Save a post and it will wait here, just for you." /> : null}
      {saved.data ? <PostList posts={saved.data.items} /> : null}
    </div>
  );
}
