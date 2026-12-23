import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Camera, Clapperboard, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Avatar, Badge, messageOf } from "@/components/brand";
import { fileToImageData } from "@/lib/social/media";
import { getProfile, listProfilePosts, listRelations, openThread, setBlock, setFollow, setFriend, updateProfile } from "@/lib/social/server";
import type { Profile } from "@/lib/social/types";

export const Route = createFileRoute("/_app/u/$username")({ component: ProfilePage });

function ProfilePage() {
  const { username } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"posts" | "shorts" | "photos" | "people">("posts");
  const [peopleKind, setPeopleKind] = useState<"followers" | "following" | "friends">("followers");
  const [editing, setEditing] = useState(false);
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
    if (!profile.data?.isMe) return;
    const hash = window.location.hash;
    if (hash === "#edit" || hash === "#profile-edit") setEditing(true);
  }, [profile.data?.isMe, profile.data?.userId]);
  useEffect(() => {
    if (!editing) return;
    const timer = window.setTimeout(() => {
      document.getElementById("profile-edit")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 40);
    return () => window.clearTimeout(timer);
  }, [editing]);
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
  const piece = useMutation({
    mutationFn: (patch: { avatarUrl?: string | null; coverUrl?: string | null }) => {
      const current = profile.data;
      if (!current) throw new Error("Still loading your profile.");
      return updateProfile({
        data: {
          displayName: current.displayName,
          username: current.username,
          bio: current.bio,
          location: current.location,
          website: current.website,
          accountType: current.accountType,
          isPrivate: current.isPrivate,
          avatarUrl: patch.avatarUrl === undefined ? current.avatarUrl : patch.avatarUrl,
          coverUrl: patch.coverUrl === undefined ? current.coverUrl : patch.coverUrl,
        },
      });
    },
    onSuccess: async () => {
      toast.success("Picture updated");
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
  function showPeople(kind: "followers" | "following") {
    setTab("people");
    setPeopleKind(kind);
    requestAnimationFrame(() => document.getElementById("profile-people")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  if (profile.isLoading) return <p className="px-4 py-8 text-muted">Loading profile…</p>;
  if (profile.isError || !profile.data) return <p className="px-4 py-8 text-danger">{messageOf(profile.error)}</p>;
  const person = profile.data;
  const posts = body.data?.posts ?? [];
  const photos = posts.filter((post) => post.mediaKind === "image" && post.mediaUrl);
  const shown = tab === "photos" ? photos : posts;
  return (
    <div className="mx-auto max-w-xl pb-8">
      <section className="overflow-hidden">
        <div className="relative h-36 bg-moss-soft sm:h-44">
          {person.coverUrl ? <img src={person.coverUrl} alt="" className="h-full w-full object-cover" /> : null}
          {person.isMe ? (
            <PictureChip className="absolute right-3 bottom-3" label="Cover" onPick={(url) => piece.mutate({ coverUrl: url })} />
          ) : null}
        </div>
        <div className="px-4 pb-2 text-center">
          <div className="relative mx-auto -mt-12 h-24 w-24">
            <Avatar src={person.avatarUrl} name={person.displayName} className="h-24 w-24 text-3xl ring-2 ring-gold ring-offset-4 ring-offset-paper" />
            {person.isMe ? (
              <PictureChip className="absolute right-0 bottom-0" label="Photo" iconOnly onPick={(url) => piece.mutate({ avatarUrl: url })} />
            ) : null}
          </div>
          <h1 className="mt-3 flex flex-wrap items-center justify-center gap-1.5 break-words text-lg font-semibold tracking-tight">
            {person.displayName}
            <Badge kind={person.badge} />
          </h1>
          <p className="text-sm text-muted">@{person.username}</p>
          {person.isMe && person.email && person.displayName.trim().toLowerCase() === person.email.split("@")[0]?.trim().toLowerCase() ? (
            <p className="mt-2 text-xs text-gold">Your provider didn't share a full name. Add the name you want under Edit Profile.</p>
          ) : null}
          {person.badge === "founder" ? <p className="text-xs font-semibold text-gold">Official founder</p> : null}
          <p className="mt-1 text-xs text-muted">Joined {joinedOn(person.createdAt)}</p>
          {person.bio ? <p className="mx-auto mt-3 max-w-[38ch] break-words text-xs leading-relaxed whitespace-pre-wrap">{person.bio}</p> : person.isMe ? <p className="mx-auto mt-3 max-w-[38ch] text-xs text-muted">No biography yet</p> : null}
          {person.location ? <p className="mt-1 break-words text-xs text-muted">{person.location}</p> : person.isMe ? <p className="mt-1 text-xs text-muted">No location yet</p> : null}
          {person.website ? <a href={person.website} className="mt-1 block break-words text-xs text-gold" target="_blank" rel="noreferrer">{person.website.replace(/^https?:\/\//, "")}</a> : null}
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {person.isMe ? (
            <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}>Edit Profile</button>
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
        {person.isMe && editing ? <ProfileEditor person={person} onPicture={(patch) => piece.mutate(patch)} /> : null}
        <dl className="mt-6 grid grid-cols-3 gap-2 rounded-3xl bg-card py-4 ring-1 ring-line">
          <Stat value={person.followers} label="Followers" onClick={() => showPeople("followers")} />
          <Stat value={person.following} label="Following" onClick={() => showPeople("following")} />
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
        </div>
      </section>
      <nav id="profile-people" className="mt-6 flex gap-5 overflow-x-auto border-b border-line px-4 text-xs font-medium">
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

function friendLabel(person: Profile) {
  if (person.friendStatus === "friends") return "Friends";
  if (person.friendStatus === "pending_out") return "Requested";
  if (person.friendStatus === "pending_in") return "Accept";
  return "Add friend";
}

function joinedOn(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "this grove";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

function ProfileEditor({ person, onPicture }: { person: Profile; onPicture: (patch: { avatarUrl?: string; coverUrl?: string }) => void }) {
  const qc = useQueryClient();
  const [displayName, setDisplayName] = useState(person.displayName);
  const [username, setUsername] = useState(person.username);
  const [bio, setBio] = useState(person.bio);
  const [location, setLocation] = useState(person.location);
  const [website, setWebsite] = useState(person.website);
  useEffect(() => {
    setDisplayName(person.displayName);
    setUsername(person.username);
    setBio(person.bio);
    setLocation(person.location);
    setWebsite(person.website);
  }, [person.userId, person.displayName, person.username, person.bio, person.location, person.website]);
  const save = useMutation({
    mutationFn: () => updateProfile({
      data: {
        displayName,
        username,
        bio,
        location,
        website,
        accountType: person.accountType,
        isPrivate: person.isPrivate,
        avatarUrl: person.avatarUrl,
        coverUrl: person.coverUrl,
      },
    }),
    onSuccess: async (next) => {
      toast.success("Saved");
      await qc.invalidateQueries({ queryKey: ["me"] });
      await qc.invalidateQueries({ queryKey: ["profile", person.username] });
      await qc.invalidateQueries({ queryKey: ["profile", next.username] });
      if (next.username !== person.username) window.location.assign(`/u/${next.username}`);
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  const privacy = useMutation({
    mutationFn: () => updateProfile({
      data: {
        displayName: person.displayName,
        username: person.username,
        bio: person.bio,
        location: person.location,
        website: person.website,
        accountType: person.accountType,
        isPrivate: !person.isPrivate,
        avatarUrl: person.avatarUrl,
        coverUrl: person.coverUrl,
      },
    }),
    onSuccess: async () => {
      toast.success(person.isPrivate ? "Your grove is public" : "Your grove is private");
      await qc.invalidateQueries({ queryKey: ["me"] });
      await qc.invalidateQueries({ queryKey: ["profile", person.username] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <form id="profile-edit" className="mt-4 space-y-3 rounded-3xl bg-card p-4 text-left ring-1 ring-line" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <div>
        <h2 className="font-display text-2xl">Edit Profile</h2>
        <p className="text-sm text-muted">This saves to your account. Other people only see what you choose to show.</p>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block font-semibold">Display name</span>
        <input className="field" value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="name" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-semibold">Username</span>
        <input className="field" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-semibold">Biography</span>
        <textarea className="field min-h-20" value={bio} onChange={(event) => setBio(event.target.value)} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-semibold">Location</span>
        <input className="field" value={location} onChange={(event) => setLocation(event.target.value)} autoComplete="address-level2" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-semibold">Website</span>
        <input className="field" value={website} onChange={(event) => setWebsite(event.target.value)} inputMode="url" autoComplete="url" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <PictureChip label="Profile picture" onPick={(url) => onPicture({ avatarUrl: url })} />
        <PictureChip label="Cover" onPick={(url) => onPicture({ coverUrl: url })} />
      </div>
      <button type="button" className="btn btn-ghost w-full" onClick={() => privacy.mutate()} disabled={privacy.isPending}>
        {person.isPrivate ? "Private grove · make public" : "Public grove · make private"}
      </button>
      <button className="btn btn-primary w-full" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save profile"}</button>
    </form>
  );
}

function PictureChip({
  label,
  onPick,
  className = "",
  iconOnly = false,
}: {
  label: string;
  onPick: (url: string) => void;
  className?: string;
  iconOnly?: boolean;
}) {
  return (
    <label className={`btn btn-ghost bg-card/90 ${iconOnly ? "h-8 min-h-8 w-8 px-0" : ""} ${className}`}>
      <Camera className="size-4" />
      {iconOnly ? <span className="sr-only">{label}</span> : label}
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
