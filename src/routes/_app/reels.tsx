import { createFileRoute, Link } from "@tanstack/react-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, MessageCircle, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar, EmptyGrove, messageOf } from "@/components/brand";
import { useCreate } from "@/lib/social/create-store";
import { addReelComment, listReelComments, listReels, seeReel, setFollow, toggleReelLike } from "@/lib/social/server";
import type { Reel } from "@/lib/social/types";

export const Route = createFileRoute("/_app/reels")({ component: ReelsPage });

function ReelsPage() {
  const openCreate = useCreate((state) => state.openCreate);
  const reels = useInfiniteQuery({
    queryKey: ["reels"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => listReels({ data: { cursor: pageParam } }),
    getNextPageParam: (last) => last.nextCursor,
  });
  const items = reels.data?.pages.flatMap((page) => page.items) ?? [];
  const [muted, setMuted] = useState(true);
  if (reels.isLoading) {
    return <main className="grid min-h-dvh place-items-center bg-ink text-on-photo">Loading reels…</main>;
  }
  if (!items.length) {
    return (
      <main className="min-h-dvh bg-paper px-4 py-6">
        <Link to="/" className="btn btn-ghost">Back home</Link>
        <div className="mx-auto mt-4 max-w-md">
          <EmptyGrove title="No reels yet." body="When someone shares a short video, it fills this screen. Yours can be first." />
          <button type="button" className="btn btn-primary mt-4" onClick={() => openCreate("reel")}>Share a reel</button>
        </div>
      </main>
    );
  }
  return (
    <main className="reel-scroller bg-ink text-on-photo">
      {items.map((reel, index) => (
        <ReelSlide
          key={reel.id}
          reel={reel}
          muted={muted}
          onToggleMute={() => setMuted((value) => !value)}
          onNearEnd={index === items.length - 2 ? () => void reels.fetchNextPage() : undefined}
        />
      ))}
    </main>
  );
}

function ReelSlide({
  reel,
  muted,
  onToggleMute,
  onNearEnd,
}: {
  reel: Reel;
  muted: boolean;
  onToggleMute: () => void;
  onNearEnd?: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);
  const [comments, setComments] = useState(false);
  const qc = useQueryClient();
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const on = entry.isIntersecting && entry.intersectionRatio > 0.65;
        setActive(on);
        if (on) onNearEnd?.();
      },
      { threshold: [0.65] },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [onNearEnd]);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (active) void video.play().catch(() => undefined);
    else video.pause();
  }, [active]);
  useEffect(() => {
    if (active) void seeReel({ data: { id: reel.id } }).catch(() => undefined);
  }, [active, reel.id]);
  const like = useMutation({
    mutationFn: () => toggleReelLike({ data: { id: reel.id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reels"] }),
    onError: (error) => toast.error(messageOf(error)),
  });
  const follow = useMutation({
    mutationFn: () => setFollow({ data: { userId: reel.authorId, on: !reel.followingAuthor } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reels"] }),
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <section ref={ref} className="reel-slide relative">
      <video
        ref={videoRef}
        src={reel.videoUrl}
        poster={reel.posterUrl ?? undefined}
        className="h-full w-full object-cover"
        playsInline
        loop
        muted={muted}
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/80 via-transparent to-ink/30" />
      <Link to="/" className="absolute top-4 left-4 z-10 grid h-11 w-11 place-items-center rounded-full bg-ink/50 text-on-photo" aria-label="Close reels">
        <X className="size-5" />
      </Link>
      <button type="button" className="absolute top-4 right-4 z-10 grid h-11 w-11 place-items-center rounded-full bg-ink/50" onClick={onToggleMute} aria-label={muted ? "Unmute" : "Mute"}>
        {muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
      </button>
      <div className="absolute right-3 bottom-28 z-10 flex flex-col items-center gap-4">
        <button type="button" className="grid place-items-center text-on-photo" onClick={() => like.mutate()} aria-label="Like reel">
          <Heart className={`size-7 ${reel.liked ? "fill-clay text-clay" : ""}`} />
          <span className="text-xs tabular-nums">{reel.likeCount}</span>
        </button>
        <button type="button" className="grid place-items-center" onClick={() => setComments(true)} aria-label="Comments">
          <MessageCircle className="size-7" />
          <span className="text-xs tabular-nums">{reel.commentCount}</span>
        </button>
      </div>
      <div className="absolute inset-x-0 bottom-6 z-10 px-4 pr-20">
        <div className="flex items-center gap-2">
          <Link to="/u/$username" params={{ username: reel.username }}>
            <Avatar src={reel.avatarUrl} name={reel.displayName} className="h-10 w-10" />
          </Link>
          <Link to="/u/$username" params={{ username: reel.username }} className="font-semibold">@{reel.username}</Link>
          {!reel.followingAuthor ? (
            <button type="button" className="btn btn-primary px-3" onClick={() => follow.mutate()}>Follow</button>
          ) : null}
        </div>
        {reel.caption ? <p className="mt-2 max-w-md text-sm">{reel.caption}</p> : null}
        <p className="mt-1 text-xs text-on-photo/75 tabular-nums">{reel.viewCount} views</p>
      </div>
      {comments ? <ReelComments reelId={reel.id} onClose={() => setComments(false)} /> : null}
    </section>
  );
}

function ReelComments({ reelId, onClose }: { reelId: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const comments = useQuery({ queryKey: ["reel-comments", reelId], queryFn: () => listReelComments({ data: { id: reelId } }) });
  const send = useMutation({
    mutationFn: () => addReelComment({ data: { id: reelId, body } }),
    onSuccess: async () => {
      setBody("");
      await qc.invalidateQueries({ queryKey: ["reel-comments", reelId] });
      await qc.invalidateQueries({ queryKey: ["reels"] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <div className="absolute inset-x-0 bottom-0 z-20 max-h-[60dvh] overflow-y-auto rounded-t-3xl bg-card p-4 text-ink">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">Comments</h2>
        <button type="button" onClick={onClose}>Close</button>
      </div>
      {comments.isLoading ? <p className="text-sm text-muted">Loading comments…</p> : null}
      <ul className="space-y-3">
        {comments.data?.map((comment) => (
          <li key={comment.id} className="text-sm">
            <span className="font-semibold">{comment.displayName}</span> {comment.body}
          </li>
        ))}
      </ul>
      <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (body.trim()) send.mutate(); }}>
        <input className="field" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Comment" />
        <button className="btn btn-primary" disabled={send.isPending}>Send</button>
      </form>
    </div>
  );
}
