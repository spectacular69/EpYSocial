import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { messageOf } from "@/components/brand";
import { decideVerification, getMe, listVerifications } from "@/lib/social/server";

export const Route = createFileRoute("/_app/desk")({ component: DeskPage });

function DeskPage() {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: () => getMe() });
  const queue = useQuery({
    queryKey: ["desk"],
    queryFn: () => listVerifications(),
    enabled: Boolean(me.data?.canManage),
  });
  if (me.isLoading) return <p className="px-4 py-8 text-muted">Opening the desk…</p>;
  if (!me.data?.canManage) return <p className="px-4 py-8 text-muted">This desk is not on your account.</p>;
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
      <div>
        <p className="kicker">Private</p>
        <h1 className="font-display text-4xl">Desk</h1>
        <p className="mt-1 text-sm text-muted">Verification only. This page is not linked for other people, and the role is not shown on your public profile.</p>
      </div>
      {queue.data?.length === 0 ? <p className="text-sm text-muted">Nothing is waiting.</p> : null}
      {queue.data?.map((item) => <Application key={item.id} item={item} onDone={() => qc.invalidateQueries({ queryKey: ["desk"] })} />)}
    </div>
  );
}

function Application({
  item,
  onDone,
}: {
  item: {
    id: string;
    username: string;
    displayName: string;
    kind: string;
    legalName: string;
    website: string;
    explanation: string;
    status: string;
  };
  onDone: () => void;
}) {
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: (action: "approve" | "reject" | "info" | "revoke") => decideVerification({ data: { id: item.id, action, note } }),
    onSuccess: () => {
      toast.success("Recorded");
      setNote("");
      onDone();
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <article className="grove space-y-2 p-4">
      <p className="font-semibold">{item.displayName} <span className="font-normal text-muted">@{item.username}</span></p>
      <p className="text-sm capitalize text-muted">{item.status} · {item.kind} · {item.legalName}</p>
      {item.website ? <p className="text-sm">{item.website}</p> : null}
      <p className="text-sm whitespace-pre-wrap">{item.explanation}</p>
      <Link to="/u/$username" params={{ username: item.username }} className="text-sm font-semibold text-moss">Open profile</Link>
      <textarea className="field min-h-16" placeholder="Reason, shown to them" value={note} onChange={(event) => setNote(event.target.value)} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={decide.isPending} onClick={() => decide.mutate("approve")}>Approve</button>
        <button type="button" className="btn btn-ghost" disabled={decide.isPending} onClick={() => decide.mutate("info")}>Ask for more</button>
        <button type="button" className="btn btn-ghost" disabled={decide.isPending} onClick={() => decide.mutate("reject")}>Reject</button>
        <button type="button" className="btn btn-ghost" disabled={decide.isPending} onClick={() => decide.mutate("revoke")}>Revoke</button>
      </div>
    </article>
  );
}
