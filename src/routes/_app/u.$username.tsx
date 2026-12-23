import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Clapperboard, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Avatar, messageOf } from "@/components/brand";
import { fileToImageData } from "@/lib/social/media";
import { getProfile, listProfilePosts, listRelations, openThread, setBlock, setFollow, setFriend, updateProfile } from "@/lib/social/server";
import type { Profile } from "@/lib/social/types";

export const Route = createFileRoute("/_app/u/$username")({ component: ProfilePage });

function ProfilePage() {
  const { username } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"posts" | "shorts" | "photos" | "people">("posts");
  const [editing, setEditing] = useState(false);
  const [peopleKind, setPeopleKind] = useState<"followers" | "following" | "friends">("followers");
  const profile = useQuery({ queryKey: ["profile", username], queryFn: () => getProfile({ data: { username } }) });
  const body = useQuery({
    queryKey: ["profile-posts", username],
    queryFn: () => listProfilePosts({ data: { username } }),
    enabled: Boolean(profile.data),
  });
  const people = useQuery({
    queryKey: ["relations", username, peopleKind],
    queryFn: () => listRelations({ data: { username, kind: peopleKind } }),
    enabled: tab === "people" && Boolean(profile.data),
  });
  useEffect(() => {
    if (profile.data?.isMe && window.location.hash === "#edit") setEditing(true);
  }, [profile.data?.isMe]);
  const follow = useMutation({
    mutationFn: () => setFollow({ data: { userId: profile.data?.userId ?? "", on: !profile.data?.isFollowing } }),
    onSuccess: refresh,
    onError: (error) => toast.error(messageOf(error)),
  });
  const friend = useMutation({
    mutationFn: () => {
      const status = profile.data?.friendStatus;
      const action = status === "pending_in" ? "accept" : status === "friends" ? "remove" : status === "pending_out" ? "remove" : "request";
      return setFriend({ data: { userId: profile.data?.userId ?? "", action } });
    },
    onSuccess: refresh,
    onError: (error) => toast.error(messageOf(error)),
  });
  const block = useMutation({
    mutationFn: () => setBlock({ data: { userId: profile.data?.userId ?? "", on: !profile.data?.blockedByMe } }),
    onSuccess: async () => {
      toast.success(profile.data?.blockedByMe ? "Unblocked" : "Blocked");
      await refresh();
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  const message = useMutation({
    mutationFn: () => openThread({ data: { userId: profile.data?.userId ?? "" } }),
    onSuccess: (thread) => navigate({ to: "/messages/$conversationId", params: { conversationId: thread.id } }),
    onError: (error) => toast.error(messageOf(error)),
  });
  async function refresh() {
    await qc.invalidateQueries({ queryKey: ["profile", username] });
    await qc.invalidateQueries({ queryKey: ["profile-posts", username] });
    await qc.invalidateQueries({ queryKey: ["me"] });
    await qc.invalidateQueries({ queryKey: ["suggestions"] });
  }
  if (profile.isLoading) return <p className="px-4 py-8 text-muted">Loading profile…</p>;
  if (profile.isError || !profile.data) return <p className="px-4 py-8 text-danger">{messageOf(profile.error)}</p>;
  const person = profile.data;
  const posts = body.data?.posts ?? [];
  const photos = posts.filter((post) => post.mediaKind === "image" && post.mediaUrl);
  const shown = tab === "photos" ? photos : posts;
  return (
    <div className="mx-auto max-w-xl pb-8">
      <section className="px-4 pt-6 text-center">
        <Avatar src={person.avatarUrl} name={person.displayName} className="mx-auto h-24 w-24 text-3xl ring-2 ring-gold ring-offset-4 ring-offset-paper" />
        <h1 className="mt-4 flex items-center justify-center gap-1.5 text-lg font-semibold tracking-tight">
          {person.username}
          <span className="grid h-4 w-4 place-items-center rounded-full bg-gold text-[9px] font-black text-ink">✓</span>
        </h1>
        <p className="text-xs text-muted">{person.displayName} · {labelType(person.accountType)}</p>
        {person.bio ? <p className="mx-auto mt-3 max-w-[38ch] text-xs leading-relaxed whitespace-pre-wrap">{person.bio}</p> : null}
        {person.location ? <p className="mt-1 text-xs text-muted">{person.location}</p> : null}
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {person.isMe ? (
            <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}>Edit profile</button>
          ) : person.blockedMe ? (
            <p className="text-sm text-muted">You can't reach this person.</p>
          ) : person.blockedByMe ? (
            <button type="button" className="btn btn-primary" onClick={() => block.mutate()} disabled={block.isPending}>Unblock</button>
          ) : (
            <>
              <button type="button" className="btn btn-primary" onClick={() => follow.mutate()}>{person.isFollowing ? "Following" : "Follow"}</button>
              <button type="button" className="btn btn-ghost" onClick={() => friend.mutate()}>{friendLabel(person)}</button>
              <button type="button" className="btn btn-ghost" onClick={() => message.mutate()}>Message</button>
              <button type="button" className="btn btn-ghost" onClick={() => block.mutate()} disabled={block.isPending}>Block</button>
            </>
          )}
        </div>
        <dl className="mt-6 grid grid-cols-3 gap-2 rounded-3xl bg-card py-4 ring-1 ring-line">
          <Stat value={person.followers} label="Followers" onClick={() => { setTab("people"); setPeopleKind("followers"); }} />
          <Stat value={person.following} label="Following" onClick={() => { setTab("people"); setPeopleKind("following"); }} />
          <Stat value={person.likesReceived} label="Likes" />
        </dl>
        <div className="mt-3 grid grid-cols-3 gap-2 text-[10px] font-medium">
          <Link to="/groups" className="rounded-2xl bg-moss-soft py-3 text-ink">
            <Users className="mx-auto mb-1 size-4" />
            Groves
          </Link>
          <Link to="/saved" className="rounded-2xl bg-moss-soft py-3 text-ink">
            <Bookmark className="mx-auto mb-1 size-4" />
            Saved
          </Link>
          <button type="button" className="rounded-2xl bg-moss-soft py-3" onClick={() => setTab("shorts")}>
            <Clapperboard className="mx-auto mb-1 size-4" />
            Shorts
          </button>
        </div>
      </section>
      <nav className="mt-6 flex gap-5 overflow-x-auto border-b border-line px-4 text-xs font-medium">
        {([
          ["posts", "Posts"],
          ["shorts", "Shorts"],
          ["photos", "Photos"],
          ["people", "People"],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`shrink-0 border-b-2 pb-2 ${tab === id ? "border-gold text-gold" : "border-transparent text-muted"}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="pt-0.5">
        {body.data?.locked ? <p className="m-4 grove p-4 text-sm">This grove is private. Follow to see what's planted.</p> : null}
        {tab !== "people" && tab !== "shorts" && body.data && !body.data.locked ? (
          shown.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted">Nothing here yet.</p> : (
            <div className="grid grid-cols-3 gap-0.5">
              {shown.map((post) => (
                <Link key={post.id} to="/p/$postId" params={{ postId: post.id }} className="aspect-square overflow-hidden bg-moss-soft">
                  {post.mediaUrl && post.mediaKind === "image" ? (
                    <img src={post.mediaUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full items-end p-2 text-left text-[11px] leading-snug">{post.body || "Note"}</span>
                  )}
                </Link>
              ))}
            </div>
          )
        ) : null}
        {tab === "shorts" && body.data && !body.data.locked ? (
          body.data.reels.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted">No shorts yet.</p> : (
            <div className="grid grid-cols-3 gap-0.5">
              {body.data.reels.map((reel) => (
                <Link key={reel.id} to="/reels" className="relative aspect-[3/4] overflow-hidden bg-ink text-on-photo">
                  {reel.posterUrl ? <img src={reel.posterUrl} alt="" className="h-full w-full object-cover" /> : null}
                  <span className="absolute inset-x-0 bottom-0 bg-ink/50 p-2 text-[11px]">{reel.caption || "Short"}</span>
                </Link>
              ))}
            </div>
          )
        ) : null}
        {tab === "people" ? (
          <div className="space-y-2 px-4 py-4">
            <div className="flex gap-2">
              {(["followers", "following", "friends"] as const).map((kind) => (
                <button key={kind} type="button" className={`btn capitalize ${peopleKind === kind ? "btn-moss" : "btn-ghost"}`} onClick={() => setPeopleKind(kind)}>{kind}</button>
              ))}
            </div>
            {people.data?.length === 0 ? <p className="text-sm text-muted">No one here yet.</p> : null}
            {people.data?.map((item) => (
              <Link key={item.userId} to="/u/$username" params={{ username: item.username }} className="grove flex items-center gap-3 p-3">
                <Avatar src={item.avatarUrl} name={item.displayName} className="h-10 w-10" />
                <span>
                  <span className="block font-semibold">{item.displayName}</span>
                  <span className="text-sm text-muted">@{item.username}</span>
                </span>
              </Link>
            ))}
          </div>
        ) : null}
        {body.isLoading ? <p className="px-4 py-6 text-muted">Loading profile…</p> : null}
      </div>
      {editing && person.isMe ? <EditProfile person={person} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}

function Stat({ value, label, onClick }: { value: number; label: string; onClick?: () => void }) {
  const inner = (
    <>
      <dd className="text-sm font-semibold tabular-nums">{compact(value)}</dd>
      <dt className="text-[10px] text-muted">{label}</dt>
    </>
  );
  if (!onClick) return <div>{inner}</div>;
  return <button type="button" onClick={onClick}>{inner}</button>;
}

function compact(value: number) {
  if (value >= 1_000_000) return `${trim(value / 1_000_000)}M`;
  if (value >= 10_000) return `${trim(value / 1_000)}K`;
  return String(value);
}

function trim(value: number) {
  return value.toFixed(1).replace(/\.0$/, "");
}

function labelType(value: Profile["accountType"]) {
  if (value === "creator") return "Creator";
  if (value === "business") return "Business";
  return "Personal";
}

function friendLabel(person: Profile) {
  if (person.friendStatus === "friends") return "Friends";
  if (person.friendStatus === "pending_out") return "Requested";
  if (person.friendStatus === "pending_in") return "Accept";
  return "Add friend";
}

function EditProfile({ person, onClose }: { person: Profile; onClose: () => void }) {
  const qc = useQueryClient();
  const [displayName, setDisplayName] = useState(person.displayName);
  const [username, setUsername] = useState(person.username);
  const [bio, setBio] = useState(person.bio);
  const [location, setLocation] = useState(person.location);
  const [website, setWebsite] = useState(person.website);
  const [accountType, setAccountType] = useState(person.accountType);
  const [isPrivate, setIsPrivate] = useState(person.isPrivate);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(person.avatarUrl);
  const [coverUrl, setCoverUrl] = useState<string | null>(person.coverUrl);
  const save = useMutation({
    mutationFn: () => updateProfile({ data: { displayName, username, bio, location, website, accountType, isPrivate, avatarUrl, coverUrl } }),
    onSuccess: async (next) => {
      toast.success("Grove updated");
      await qc.invalidateQueries({ queryKey: ["me"] });
      await qc.invalidateQueries({ queryKey: ["profile", next.username] });
      onClose();
      if (next.username !== person.username) window.location.assign(`/u/${next.username}`);
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <div className="fixed inset-0 z-40 grid place-items-end bg-ink/40 sm:place-items-center">
      <form className="max-h-[90dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-3xl bg-card p-4 sm:rounded-card" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <h2 className="font-display text-2xl">Edit your grove</h2>
        <input className="field" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        <input className="field" value={username} onChange={(event) => setUsername(event.target.value)} />
        <textarea className="field min-h-20" value={bio} onChange={(event) => setBio(event.target.value)} placeholder="Bio" />
        <input className="field" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Place" />
        <input className="field" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="https://" />
        <select className="field" value={accountType} onChange={(event) => setAccountType(event.target.value as Profile["accountType"])}>
          <option value="personal">Personal</option>
          <option value="creator">Creator</option>
          <option value="business">Business</option>
        </select>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={isPrivate} onChange={(event) => setIsPrivate(event.target.checked)} />
          Private account
        </label>
        <Picture label="Profile picture" onPick={setAvatarUrl} />
        <Picture label="Cover" onPick={setCoverUrl} />
        <div className="flex gap-2">
          <button className="btn btn-primary" disabled={save.isPending}>Save</button>
          <button className="btn btn-ghost" type="button" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>
  );
}

function Picture({ label, onPick }: { label: string; onPick: (url: string) => void }) {
  return (
    <label className="btn btn-ghost w-full">
      {label}
      <input
        className="sr-only"
        type="file"
        accept="image/*"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          try {
            onPick(await fileToImageData(file));
          } catch (error) {
            toast.error(messageOf(error));
          }
        }}
      />
    </label>
  );
}
