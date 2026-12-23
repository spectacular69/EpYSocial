import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { messageOf } from "@/components/brand";
import { PostCard } from "@/components/feed";
import { getPost } from "@/lib/social/server";

export const Route = createFileRoute("/_app/p/$postId")({ component: PostPage });

function PostPage() {
  const { postId } = Route.useParams();
  const post = useQuery({ queryKey: ["post", postId], queryFn: () => getPost({ data: { id: postId } }) });
  return (
    <div className="mx-auto max-w-xl space-y-3 px-4 py-5">
      <Link to="/" className="text-sm font-semibold text-moss">Back to the grove</Link>
      {post.isLoading ? <p className="text-muted">Loading post…</p> : null}
      {post.isError ? <p className="text-danger">{messageOf(post.error)}</p> : null}
      {post.data ? <PostCard post={post.data} /> : null}
    </div>
  );
}
