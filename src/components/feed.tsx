import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Heart, MessageCircle, MoreHorizontal, Repeat2, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, Badge, messageOf, timeAgo } from "@/components/brand";
import { useCreate } from "@/lib/social/create-store";
import {
  addComment,
  deleteComment,
  deletePost,
  listComments,
  listStories,
  seeStory,
  toggleCommentLike,
  toggleLike,
  toggleSave,
  updatePost,
  votePoll,
} from "@/lib/social/server";
import type { Comment, Post, Story } from "@/lib/social/types";

const STORY_CLASS: Record<string, string> = {
  clay: "story-clay",
  moss: "story-moss",
  ink: "story-ink",
  gold: "story-gold",
};

export function RichText({ text }: { text: string }) {
  const parts = text.split(/([@#][A-Za-z0-9_]+)/g);
  return (
    <p className="whitespace-pre-wrap">
      {parts.map((part, index) => {
        if (part.startsWith("@") && part.length > 1) {
          return (
            <Link key={index} to="/u/$username" params={{ username: part.slice(1) }} className="font-semibold text-moss">
              {part}
            </Link>
          );
        }
        if (part.startsWith("#") && part.length > 1) {
          return (
            <Link key={index} to="/explore" search={{ q: part, focus: "" }} className="font-semibold text-clay">
              {part}
            </Link>
          );
        }
        return <span key={index}>{part}</span>;
      })}
    </p>
  );
}

export function PostCard({ post }: { post: Post }) {
  const qc = useQueryClient();
  const openCreate = useCreate((state) => state.openCreate);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(post.body);
  const [menu, setMenu] = useState(false);
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["feed"] });
    await qc.invalidateQueries({ queryKey: ["post", post.id] });
    await qc.invalidateQueries({ queryKey: ["saved"] });
  };
  const like = useMutation({
    mutationFn: () => toggleLike({ data: { id: post.id } }),
    onSuccess: refresh,
    onError: (error) => toast.error(messageOf(error)),
  });
  const save = useMutation({
    mutationFn: () => toggleSave({ data: { id: post.id } }),
    onSuccess: refresh,
    onError: (error) => toast.error(messageOf(error)),
  });
  const remove = useMutation({
    mutationFn: () => deletePost({ data: { id: post.id } }),
    onSuccess: async () => {
      toast.success("Post removed");
      await refresh();
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  const edit = useMutation({
    mutationFn: () => updatePost({ data: { id: post.id, body: draft, visibility: post.visibility } }),
    onSuccess: async () => {
      setEditing(false);
      await refresh();
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  const vote = useMutation({
    mutationFn: (optionId: string) => votePoll({ data: { postId: post.id, optionId } }),
    onSuccess: refresh,
    onError: (error) => toast.error(messageOf(error)),
  });

  return (
    <article className="grove overflow-hidden">
      <header className="flex items-center gap-3 p-3">
        <Link to="/u/$username" params={{ username: post.username }}>
          <Avatar src={post.avatarUrl} name={post.displayName} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link to="/u/$username" params={{ username: post.username }} className="flex items-center gap-1 truncate font-semibold">
            {post.displayName}
            <Badge kind={post.badge} />
          </Link>
          <p className="truncate text-sm text-muted">
            @{post.username}
            {post.groupSlug ? (
              <>
                {" · "}
                <Link to="/groups/$slug" params={{ slug: post.groupSlug }} className="text-moss">
                  {post.groupName}
                </Link>
              </>
            ) : null}{" "}
            · {timeAgo(post.createdAt)}
          </p>
        </div>
        <div className="relative">
          <button type="button" className="btn-quiet" aria-label="Post actions" onClick={() => setMenu((value) => !value)}>
            <MoreHorizontal className="size-5" />
          </button>
          {menu ? (
            <div className="absolute right-0 z-10 w-40 grove p-1 shadow-none">
              <button type="button" className="nav-link w-full" onClick={() => { setMenu(false); openCreate("post", post.id); }}>
                Repost
              </button>
              <button
                type="button"
                className="nav-link w-full"
                onClick={async () => {
                  const url = `${window.location.origin}/p/${post.id}`;
                  await navigator.clipboard.writeText(url);
                  toast.success("Link copied");
                  setMenu(false);
                }}
              >
                Copy link
              </button>
            </div>
          ) : null}
        </div>
      </header>
      {post.mediaUrl && post.mediaKind === "image" ? (
        <img src={post.mediaUrl} alt="" className="gallery-media" />
      ) : null}
      {post.mediaUrl && post.mediaKind === "video" ? (
        <video src={post.mediaUrl} controls playsInline className="gallery-media" />
      ) : null}
      <div className="space-y-3 px-4 py-3">
        {editing ? (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              edit.mutate();
            }}
          >
            <textarea className="field min-h-24" value={draft} onChange={(event) => setDraft(event.target.value)} />
            <div className="flex gap-2">
              <button className="btn btn-primary" type="submit" disabled={edit.isPending}>Save</button>
              <button className="btn btn-ghost" type="button" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </form>
        ) : post.body ? (
          <RichText text={post.body} />
        ) : null}
        {post.repostOf ? (
          <div className="rounded-2xl border border-line p-3">
            <Link to="/u/$username" params={{ username: post.repostOf.username }} className="text-sm font-semibold">
              {post.repostOf.displayName}
            </Link>
            {post.repostOf.body ? <RichText text={post.repostOf.body} /> : null}
            {post.repostOf.mediaUrl && post.repostOf.mediaKind === "image" ? (
              <img src={post.repostOf.mediaUrl} alt="" className="mt-2 max-h-80 w-full rounded-xl object-cover" />
            ) : null}
          </div>
        ) : null}
        {post.repostUnavailable ? <p className="text-sm text-muted">The original post isn't available.</p> : null}
        {post.poll ? (
          <div className="space-y-2">
            {post.poll.options.map((option) => {
              const total = post.poll?.options.reduce((sum, item) => sum + item.votes, 0) ?? 0;
              const pct = total ? Math.round((option.votes / total) * 100) : 0;
              const chosen = post.poll?.myOptionId === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  className="relative w-full overflow-hidden rounded-xl border border-line px-3 py-3 text-left"
                  onClick={() => vote.mutate(option.id)}
                >
                  <span className="absolute inset-y-0 left-0 bg-moss-soft" style={{ width: `${pct}%` }} />
                  <span className="relative flex items-center justify-between gap-3">
                    <span className={chosen ? "font-semibold" : ""}>{option.label}</span>
                    <span className="tabular-nums text-sm text-muted">{pct}%</span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <footer className="flex items-center justify-between border-t border-line px-2 py-1">
        <button type="button" className={`btn-quiet px-3 ${post.liked ? "text-clay" : ""}`} onClick={() => like.mutate()} aria-label="Like">
          <Heart className={`size-5 ${post.liked ? "fill-current" : ""}`} />
          <span className="tabular-nums text-sm">{post.likeCount}</span>
        </button>
        <button type="button" className="btn-quiet px-3" onClick={() => setCommentsOpen((value) => !value)} aria-label="Comments">
          <MessageCircle className="size-5" />
          <span className="tabular-nums text-sm">{post.commentCount}</span>
        </button>
        <button type="button" className="btn-quiet px-3" aria-label="Repost" onClick={() => openCreate("post", post.id)}>
          <Repeat2 className="size-5" />
          <span className="tabular-nums text-sm">{post.repostCount}</span>
        </button>
        <button type="button" className={`btn-quiet px-3 ${post.saved ? "text-gold" : ""}`} onClick={() => save.mutate()} aria-label="Save">
          <Bookmark className={`size-5 ${post.saved ? "fill-current" : ""}`} />
        </button>
      </footer>
      {commentsOpen ? <Comments postId={post.id} /> : null}
      {editing ? null : (
        <PostOwnerTools
          post={post}
          onEdit={() => {
            setDraft(post.body);
            setEditing(true);
            setMenu(false);
          }}
          onDelete={() => remove.mutate()}
          pending={remove.isPending}
        />
      )}
    </article>
  );
}

function PostOwnerTools({
  post,
  onEdit,
  onDelete,
  pending,
}: {
  post: Post;
  onEdit: () => void;
  onDelete: () => void;
  pending: boolean;
}) {
  const me = useQueryClient().getQueryData<{ userId: string }>(["me"]);
  const [confirm, setConfirm] = useState(false);
  if (!me || me.userId !== post.authorId) return null;
  return (
    <div className="flex gap-2 border-t border-line px-3 py-2">
      <button type="button" className="text-sm font-semibold text-muted" onClick={onEdit}>Edit</button>
      {confirm ? (
        <button type="button" className="text-sm font-semibold text-danger" onClick={onDelete} disabled={pending}>
          Confirm remove
        </button>
      ) : (
        <button type="button" className="inline-flex items-center gap-1 text-sm font-semibold text-muted" onClick={() => setConfirm(true)}>
          <Trash2 className="size-3.5" /> Remove
        </button>
      )}
    </div>
  );
}

function Comments({ postId }: { postId: string }) {
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const comments = useQuery({
    queryKey: ["comments", postId],
    queryFn: () => listComments({ data: { postId } }),
  });
  const send = useMutation({
    mutationFn: () => addComment({ data: { postId, body } }),
    onSuccess: async () => {
      setBody("");
      await qc.invalidateQueries({ queryKey: ["comments", postId] });
      await qc.invalidateQueries({ queryKey: ["feed"] });
      await qc.invalidateQueries({ queryKey: ["post", postId] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteComment({ data: { id } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["comments", postId] });
      await qc.invalidateQueries({ queryKey: ["feed"] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <div className="space-y-3 border-t border-line px-4 py-3">
      {comments.isLoading ? <p className="text-sm text-muted">Loading comments…</p> : null}
      {comments.data?.length === 0 ? <p className="text-sm text-muted">No comments yet.</p> : null}
      <ul className="space-y-3">
        {comments.data?.map((comment) => (
          <CommentRow
            key={comment.id}
            comment={comment}
            onDelete={() => remove.mutate(comment.id)}
            onReply={() => setBody((value) => value.startsWith(`@${comment.username}`) ? value : `@${comment.username} ${value}`)}
          />
        ))}
      </ul>
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (body.trim()) send.mutate();
        }}
      >
        <textarea
          className="field min-h-11 flex-1"
          placeholder="Add a comment"
          value={body}
          rows={1}
          onChange={(event) => setBody(event.target.value)}
        />
        <button className="btn btn-primary px-3" type="submit" disabled={send.isPending || !body.trim()} aria-label="Post comment">
          <Send className="size-4" />
        </button>
      </form>
    </div>
  );
}

function CommentRow({ comment, onDelete, onReply }: { comment: Comment; onDelete: () => void; onReply: () => void }) {
  const qc = useQueryClient();
  const like = useMutation({
    mutationFn: () => toggleCommentLike({ data: { id: comment.id } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["comments", comment.postId] }),
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <li className="flex gap-2">
      <Link to="/u/$username" params={{ username: comment.username }}>
        <Avatar src={comment.avatarUrl} name={comment.displayName} className="h-8 w-8 text-sm" />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <Link to="/u/$username" params={{ username: comment.username }} className="font-semibold">
            {comment.displayName}
          </Link>{" "}
          <span className="text-muted">{timeAgo(comment.createdAt)}</span>
        </p>
        <p className="whitespace-pre-wrap break-words text-sm">{comment.body}</p>
        <div className="mt-1 flex items-center gap-3">
          <button type="button" className="text-xs font-semibold text-muted" onClick={onReply}>Reply</button>
          <button
            type="button"
            className={`inline-flex items-center gap-1 text-xs font-semibold ${comment.liked ? "text-clay" : "text-muted"}`}
            onClick={() => like.mutate()}
            aria-label={comment.liked ? "Unlike comment" : "Like comment"}
          >
            <Heart className={`size-3.5 ${comment.liked ? "fill-current" : ""}`} />
            {comment.likeCount > 0 ? comment.likeCount : "Like"}
          </button>
        </div>
      </div>
      {comment.isMine ? (
        <button type="button" className="text-sm text-muted" onClick={onDelete} aria-label="Delete comment">
          <Trash2 className="size-4" />
        </button>
      ) : null}
    </li>
  );
}

export function StoryRail() {
  const openCreate = useCreate((state) => state.openCreate);
  const stories = useQuery({ queryKey: ["stories"], queryFn: () => listStories() });
  const [active, setActive] = useState<Story[] | null>(null);
  const [index, setIndex] = useState(0);
  const groups = new Map<string, Story[]>();
  for (const story of stories.data ?? []) {
    const list = groups.get(story.authorId) ?? [];
    list.push(story);
    groups.set(story.authorId, list);
  }
  const rails = [...groups.values()].sort((a, b) => (a[0]?.authorId === b[0]?.authorId ? 0 : 0));
  const me = useQueryClient().getQueryData<{ userId: string; username: string }>(["me"]);
  const mine = rails.find((group) => group[0]?.authorId === me?.userId);
  const others = rails.filter((group) => group[0]?.authorId !== me?.userId);
  const open = (group: Story[]) => {
    setActive(group);
    setIndex(0);
    const story = group[0];
    if (story && story.authorId !== me?.userId) void seeStory({ data: { id: story.id } });
  };
  const current = active?.[index];
  return (
    <>
      <div className="flex gap-3 overflow-x-auto pb-1">
        <button type="button" className="w-16 shrink-0 text-center" onClick={() => (mine ? open(mine) : openCreate("story"))}>
          <span className="mx-auto grid h-16 w-16 place-items-center rounded-full border-2 border-dashed border-clay bg-card">
            {mine ? <Avatar src={mine[0].avatarUrl} name={mine[0].displayName} className="h-14 w-14" /> : <span className="font-display text-2xl text-clay">+</span>}
          </span>
          <span className="mt-1 block truncate text-xs">{mine ? "Your story" : "Add story"}</span>
        </button>
        {others.map((group) => (
          <button key={group[0].authorId} type="button" className="w-16 shrink-0 text-center" onClick={() => open(group)}>
            <span className="story-ring mx-auto grid h-16 w-16 place-items-center">
              <Avatar src={group[0].avatarUrl} name={group[0].displayName} className="h-14 w-14 ring-2 ring-card" />
            </span>
            <span className="mt-1 block truncate text-xs">{group[0].username}</span>
          </button>
        ))}
      </div>
      {current ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/80 p-4" role="dialog" aria-modal="true">
          <button type="button" className="absolute top-4 right-4 text-on-photo" onClick={() => setActive(null)}>
            Close
          </button>
          <button
            type="button"
            className={`relative h-[80dvh] w-full max-w-sm overflow-hidden rounded-3xl ${STORY_CLASS[current.bg] ?? "story-clay"}`}
            onClick={() => {
              if (active && index < active.length - 1) setIndex(index + 1);
              else setActive(null);
            }}
          >
            {current.mediaUrl ? <img src={current.mediaUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /> : null}
            <div className="relative flex h-full flex-col justify-end p-5 text-left">
              <p className="font-semibold">{current.displayName}</p>
              {current.body ? <p className="mt-2 font-display text-3xl">{current.body}</p> : null}
            </div>
          </button>
        </div>
      ) : null}
    </>
  );
}

export function PostList({ posts }: { posts: Post[] }) {
  return (
    <div className="space-y-4">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </div>
  );
}
