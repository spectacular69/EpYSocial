import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { messageOf } from "@/components/brand";
import { PostList } from "@/components/feed";
import { createPost, getGroup, joinGroup } from "@/lib/social/server";

export const Route = createFileRoute("/_app/groups/$slug")({ component: GroupPage });

function GroupPage() {
  const { slug } = Route.useParams();
  const qc = useQueryClient();
  const group = useQuery({ queryKey: ["group", slug], queryFn: () => getGroup({ data: { slug } }) });
  const [body, setBody] = useState("");
  const join = useMutation({
    mutationFn: (action: "join" | "leave") => joinGroup({ data: { id: group.data?.group.id ?? "", action } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["group", slug] });
      await qc.invalidateQueries({ queryKey: ["groups"] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  const post = useMutation({
    mutationFn: () =>
      createPost({
        data: {
          body,
          mediaUrl: "",
          mediaKind: "none",
          visibility: "public",
          groupId: group.data?.group.id ?? null,
          repostOf: null,
          poll: [],
        },
      }),
    onSuccess: async () => {
      setBody("");
      toast.success("Shared with the grove");
      await qc.invalidateQueries({ queryKey: ["group", slug] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  if (group.isLoading) return <p className="px-4 py-8 text-muted">Loading grove…</p>;
  if (group.isError || !group.data) return <p className="px-4 py-8 text-danger">{messageOf(group.error)}</p>;
  const card = group.data.group;
  const member = card.myStatus === "active";
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
      <p className="text-sm uppercase tracking-wide text-gold">{card.privacy} grove</p>
      <h1 className="font-display text-4xl">{card.name}</h1>
      <p className="text-muted">{card.description}</p>
      <p className="text-sm tabular-nums">{card.memberCount} members</p>
      {card.rules ? <p className="grove p-4 text-sm">Rules — {card.rules}</p> : null}
      <div className="flex gap-2">
        {card.myRole === "owner" ? <span className="btn btn-ghost">You keep this grove</span> : null}
        {card.myStatus === "none" ? <button type="button" className="btn btn-primary" onClick={() => join.mutate("join")}>{card.privacy === "public" ? "Join" : "Ask to join"}</button> : null}
        {card.myStatus === "pending" ? <span className="btn btn-ghost">Request waiting</span> : null}
        {member && card.myRole !== "owner" ? <button type="button" className="btn btn-ghost" onClick={() => join.mutate("leave")}>Leave</button> : null}
      </div>
      {member ? (
        <form className="grove space-y-2 p-3" onSubmit={(event) => { event.preventDefault(); post.mutate(); }}>
          <textarea className="field min-h-20" placeholder="Share with this grove" value={body} onChange={(event) => setBody(event.target.value)} />
          <button className="btn btn-primary" disabled={post.isPending || !body.trim()}>Post</button>
        </form>
      ) : (
        <p className="text-sm text-muted">{card.privacy === "public" ? "Join to post here." : "Posts stay with members."}</p>
      )}
      <PostList posts={group.data.posts} />
    </div>
  );
}
