import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Avatar, messageOf, welcomeWide } from "@/components/brand";
import { PostList } from "@/components/feed";
import { fileToImageData } from "@/lib/social/media";
import { getProfile, listProfilePosts, listRelations, openThread, setFollow, setFriend, updateProfile } from "@/lib/social/server";
import type { Profile } from "@/lib/social/types";

export const Route = createFileRoute("/_app/u/$username")({ component: ProfilePage });

function ProfilePage() {
  const { username } = Route.useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"posts" | "reels" | "people">("posts");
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
  return (
    <div className="mx-auto max-w-xl">
      <div className="relative h-44">
        <img src={person.coverUrl || welcomeWide} alt="" className="h-full w-full object-cover" />
      </div>
      <div className="px-4">
        <div className="-mt-10 flex items-end justify-between">
          <Avatar src={person.avatarUrl} name={person.displayName} className="h-24 w-24 ring-4 ring-paper text-2xl" />
          {person.isMe ? (
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(true)}>Edit grove</button>
          ) : (
            <div className="flex gap-2">
              <button type="button" className="btn btn-primary" onClick={() => follow.mutate()}>{person.isFollowing ? "Following" : "Follow"}</button>
              <button type="button" className="btn btn-ghost" onClick={() => friend.mutate()}>{friendLabel(person)}</button>
              <button type="button" className="btn btn-ghost" onClick={() => message.mutate()}>Message</button>
            </div>
          )}
        </div>
        <h1 className="mt-3 font-display text-3xl">{person.displayName}</h1>
        <p className="text-muted">@{person.username} · {person.accountType}</p>
        {person.bio ? <p className="mt-2 whitespace-pre-wrap">{person.bio}</p> : null}
        <p className="mt-1 text-sm text-muted">{[person.location, person.website].filter(Boolean).join(" · ")}</p>
        <div className="mt-4 flex gap-4 text-sm">
          <button type="button" onClick={() => { setTab("people"); setPeopleKind("followers"); }}><b className="tabular-nums">{person.followers}</b> followers</button>
          <button type="button" onClick={() => { setTab("people"); setPeopleKind("following"); }}><b className="tabular-nums">{person.following}</b> following</button>
          <span><b className="tabular-nums">{person.postCount}</b> posts</span>
        </div>
        <div className="mt-4 flex gap-2">
          {(["posts", "reels", "people"] as const).map((item) => (
            <button key={item} type="button" className={`btn capitalize ${tab === item ? "btn-moss" : "btn-ghost"}`} onClick={() => setTab(item)}>{item}</button>
          ))}
        </div>
        <div className="py-4">
          {body.data?.locked ? <p className="grove p-4 text-sm">This grove is private. Follow to see what's planted.</p> : null}
          {tab === "posts" && body.data && !body.data.locked ? <PostList posts={body.data.posts} /> : null}
          {tab === "reels" && body.data && !body.data.locked ? (
            <ul className="space-y-2">
              {body.data.reels.length === 0 ? <p className="text-muted">No reels yet.</p> : null}
              {body.data.reels.map((reel) => (
                <li key={reel.id} className="grove p-3 text-sm">
                  <span className="font-semibold">{reel.caption || "Reel"}</span>
                  <span className="block text-muted tabular-nums">{reel.likeCount} likes · {reel.viewCount} views</span>
                </li>
              ))}
            </ul>
          ) : null}
          {tab === "people" ? (
            <div className="space-y-2">
              <div className="flex gap-2">
                {(["followers", "following", "friends"] as const).map((kind) => (
                  <button key={kind} type="button" className={`btn capitalize ${peopleKind === kind ? "btn-ghost border-clay" : "btn-ghost"}`} onClick={() => setPeopleKind(kind)}>{kind}</button>
                ))}
              </div>
              {people.data?.map((item) => (
                <a key={item.userId} href={`/u/${item.username}`} className="grove flex items-center gap-3 p-3">
                  <Avatar src={item.avatarUrl} name={item.displayName} className="h-10 w-10" />
                  <span>
                    <span className="block font-semibold">{item.displayName}</span>
                    <span className="text-sm text-muted">@{item.username}</span>
                  </span>
                </a>
              ))}
            </div>
          ) : null}
          {body.isLoading ? <p className="text-muted">Loading profile…</p> : null}
        </div>
      </div>
      {editing && person.isMe ? <EditProfile person={person} onClose={() => setEditing(false)} /> : null}
    </div>
  );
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
