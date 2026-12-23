import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Avatar, EmptyGrove, timeAgo } from "@/components/brand";
import { listNotices, markNoticesRead } from "@/lib/social/server";
import type { Notice } from "@/lib/social/types";

export const Route = createFileRoute("/_app/notifications")({ component: NoticesPage });

function href(notice: Notice): { to: string; params?: Record<string, string> } {
  if (notice.kind === "message") return { to: "/messages/$conversationId", params: { conversationId: notice.entityId } };
  if (notice.kind === "follow" || notice.kind === "friend" || notice.kind === "friend_request") {
    return { to: "/u/$username", params: { username: notice.actorUsername } };
  }
  if (notice.kind === "verification") return { to: "/verify" };
  if (notice.kind === "group") return { to: "/groups" };
  if (notice.entityId) return { to: "/p/$postId", params: { postId: notice.entityId } };
  return { to: "/notifications" };
}

function NoticesPage() {
  const qc = useQueryClient();
  const notices = useQuery({ queryKey: ["notices"], queryFn: () => listNotices() });
  useEffect(() => {
    void markNoticesRead().then(() => qc.invalidateQueries({ queryKey: ["badges"] }));
  }, [qc]);
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-5">
      <h1 className="font-display text-4xl">Notices</h1>
      {notices.isLoading ? <p className="text-muted">Loading notices…</p> : null}
      {notices.data?.length === 0 ? (
        <EmptyGrove title="Nothing to tend." body="Likes, comments, follows, and messages for you will gather here." />
      ) : null}
      <ul className="space-y-2">
        {notices.data?.map((notice) => {
          const dest = href(notice);
          return (
            <li key={notice.id}>
              <Link to={dest.to} params={dest.params} className={`grove flex items-center gap-3 p-3 ${notice.read ? "" : "border-clay"}`}>
                <Avatar src={notice.actorAvatar} name={notice.actorName} />
                <span>
                  <span className="font-semibold">{notice.actorName}</span> {label(notice.kind)}
                  {notice.preview ? <span className="mt-0.5 block text-sm text-muted">{notice.preview}</span> : null}
                  <span className="text-xs text-muted">{timeAgo(notice.createdAt)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function label(kind: string) {
  if (kind === "like" || kind === "reel_like") return "liked your work";
  if (kind === "comment" || kind === "reel_comment") return "commented";
  if (kind === "follow") return "followed you";
  if (kind === "friend_request") return "asked to be friends";
  if (kind === "friend") return "is now a friend";
  if (kind === "message") return "sent a message";
  if (kind === "repost") return "reposted you";
  if (kind === "mention") return "mentioned you";
  if (kind === "verification") return "updated your verification";
  if (kind === "group") return "asked about a grove";
  if (kind === "event") return "responded to a gathering";
  return "reached you";
}
