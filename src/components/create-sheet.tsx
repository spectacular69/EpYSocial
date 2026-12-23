import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { messageOf } from "@/components/brand";
import { useCreate, type CreateMode } from "@/lib/social/create-store";
import { fileToImageData, fileToVideoData } from "@/lib/social/media";
import {
  createEvent,
  createGroup,
  createLive,
  createListing,
  createPost,
  createReel,
  createStory,
} from "@/lib/social/server";

const MODES: { id: CreateMode; label: string }[] = [
  { id: "post", label: "Post" },
  { id: "reel", label: "Reel" },
  { id: "story", label: "Story" },
  { id: "poll", label: "Poll" },
  { id: "live", label: "Live" },
  { id: "event", label: "Gathering" },
  { id: "group", label: "Grove" },
  { id: "listing", label: "Listing" },
];

export function CreateSheet() {
  const { open, mode, repostOf, close, setMode } = useCreate();
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/45" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-y-auto rounded-t-3xl border border-line bg-card p-4 md:inset-auto md:top-1/2 md:left-1/2 md:w-[34rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-card">
          <Dialog.Title className="font-display text-2xl">Plant something</Dialog.Title>
          <Dialog.Description className="mb-3 text-sm text-muted">
            It stays with your account, not just this screen.
          </Dialog.Description>
          <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
            {MODES.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`btn ${mode === item.id ? "btn-primary" : "btn-ghost"} shrink-0`}
                onClick={() => setMode(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {mode === "post" || mode === "poll" ? <PostForm poll={mode === "poll"} repostOf={repostOf} onDone={close} /> : null}
          {mode === "story" ? <StoryForm onDone={close} /> : null}
          {mode === "reel" ? <ReelForm onDone={close} /> : null}
          {mode === "live" ? <LiveForm onDone={close} /> : null}
          {mode === "event" ? <EventForm onDone={close} /> : null}
          {mode === "group" ? <GroupForm onDone={close} /> : null}
          {mode === "listing" ? <ListingForm onDone={close} /> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function useRefresh() {
  const qc = useQueryClient();
  return async () => {
    await qc.invalidateQueries();
  };
}

function PostForm({ poll, repostOf, onDone }: { poll: boolean; repostOf: string | null; onDone: () => void }) {
  const refresh = useRefresh();
  const [body, setBody] = useState("");
  const [media, setMedia] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [choices, setChoices] = useState(["", ""]);
  const save = useMutation({
    mutationFn: () =>
      createPost({
        data: {
          body,
          mediaUrl: media,
          mediaKind: media.startsWith("data:video") || /\.(mp4|webm)(\?|$)/i.test(media) ? "video" : media ? "image" : "none",
          visibility,
          groupId: null,
          repostOf,
          poll: poll ? choices : [],
        },
      }),
    onSuccess: async () => {
      toast.success(poll ? "Poll planted" : "Posted");
      await refresh();
      onDone();
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      {repostOf ? <p className="text-sm text-muted">Reposting a note from the grove.</p> : null}
      <textarea className="field min-h-28" placeholder={poll ? "Ask the grove…" : "What's growing?"} value={body} onChange={(event) => setBody(event.target.value)} />
      {poll
        ? choices.map((choice, index) => (
            <input
              key={index}
              className="field"
              placeholder={`Choice ${index + 1}`}
              value={choice}
              onChange={(event) => setChoices(choices.map((item, i) => (i === index ? event.target.value : item)))}
            />
          ))
        : null}
      {poll && choices.length < 4 ? (
        <button type="button" className="btn btn-ghost" onClick={() => setChoices([...choices, ""])}>Add a choice</button>
      ) : null}
      {!poll ? <MediaField value={media} onChange={setMedia} kind="image" /> : null}
      <select className="field" value={visibility} onChange={(event) => setVisibility(event.target.value)}>
        <option value="public">Anyone in the grove</option>
        <option value="followers">Followers</option>
        <option value="friends">Friends only</option>
      </select>
      <button className="btn btn-primary w-full" type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Share"}</button>
    </form>
  );
}

function StoryForm({ onDone }: { onDone: () => void }) {
  const refresh = useRefresh();
  const [body, setBody] = useState("");
  const [media, setMedia] = useState("");
  const [bg, setBg] = useState("clay");
  const save = useMutation({
    mutationFn: () => createStory({ data: { body, mediaUrl: media, bg } }),
    onSuccess: async () => {
      toast.success("Story is up for a day");
      await refresh();
      onDone();
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <textarea className="field min-h-24" placeholder="A line for today" value={body} onChange={(event) => setBody(event.target.value)} />
      <MediaField value={media} onChange={setMedia} kind="image" />
      <div className="flex gap-2">
        {["clay", "moss", "ink", "gold"].map((tone) => (
          <button key={tone} type="button" className={`h-11 flex-1 rounded-full story-${tone} ${bg === tone ? "ring-2 ring-ink" : ""}`} onClick={() => setBg(tone)} aria-label={tone} />
        ))}
      </div>
      <button className="btn btn-primary w-full" disabled={save.isPending}>Share story</button>
    </form>
  );
}

function ReelForm({ onDone }: { onDone: () => void }) {
  const refresh = useRefresh();
  const navigate = useNavigate();
  const [caption, setCaption] = useState("");
  const [video, setVideo] = useState("");
  const save = useMutation({
    mutationFn: () => createReel({ data: { videoUrl: video, posterUrl: "", caption } }),
    onSuccess: async () => {
      toast.success("Reel is in the grove");
      await refresh();
      onDone();
      await navigate({ to: "/reels" });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <textarea className="field min-h-20" placeholder="Caption" value={caption} onChange={(event) => setCaption(event.target.value)} />
      <MediaField value={video} onChange={setVideo} kind="video" />
      <button className="btn btn-primary w-full" disabled={save.isPending}>Share reel</button>
    </form>
  );
}

function LiveForm({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const save = useMutation({
    mutationFn: () => createLive({ data: { title } }),
    onSuccess: async (room) => {
      onDone();
      await navigate({ to: "/live/$roomId", params: { roomId: room.id } });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <p className="text-sm text-muted">A live room is a shared conversation, not a fake video broadcast.</p>
      <input className="field" placeholder="Room name" value={title} onChange={(event) => setTitle(event.target.value)} />
      <button className="btn btn-primary w-full" disabled={save.isPending}>Open room</button>
    </form>
  );
}

function EventForm({ onDone }: { onDone: () => void }) {
  const refresh = useRefresh();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [place, setPlace] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [details, setDetails] = useState("");
  const save = useMutation({
    mutationFn: () => createEvent({ data: { title, details, place, startsAt, coverUrl: "" } }),
    onSuccess: async () => {
      toast.success("Gathering planted");
      await refresh();
      onDone();
      await navigate({ to: "/events" });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <input className="field" placeholder="Name" value={title} onChange={(event) => setTitle(event.target.value)} />
      <input className="field" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
      <input className="field" placeholder="Place or link" value={place} onChange={(event) => setPlace(event.target.value)} />
      <textarea className="field min-h-20" placeholder="Details" value={details} onChange={(event) => setDetails(event.target.value)} />
      <button className="btn btn-primary w-full" disabled={save.isPending}>Create gathering</button>
    </form>
  );
}

function GroupForm({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [rules, setRules] = useState("");
  const [privacy, setPrivacy] = useState("public");
  const save = useMutation({
    mutationFn: () => createGroup({ data: { name, description, privacy, rules, coverUrl: "" } }),
    onSuccess: async (group) => {
      onDone();
      await navigate({ to: "/groups/$slug", params: { slug: group.slug } });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <input className="field" placeholder="Grove name" value={name} onChange={(event) => setName(event.target.value)} />
      <textarea className="field min-h-20" placeholder="What grows here?" value={description} onChange={(event) => setDescription(event.target.value)} />
      <textarea className="field min-h-16" placeholder="Rules" value={rules} onChange={(event) => setRules(event.target.value)} />
      <select className="field" value={privacy} onChange={(event) => setPrivacy(event.target.value)}>
        <option value="public">Public — anyone can join</option>
        <option value="private">Private — you approve members</option>
        <option value="hidden">Hidden — only people you tell</option>
      </select>
      <button className="btn btn-primary w-full" disabled={save.isPending}>Create grove</button>
    </form>
  );
}

function ListingForm({ onDone }: { onDone: () => void }) {
  const refresh = useRefresh();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [details, setDetails] = useState("");
  const [image, setImage] = useState("");
  const save = useMutation({
    mutationFn: () => createListing({ data: { title, details, price, imageUrl: image } }),
    onSuccess: async () => {
      toast.success("Listing is up");
      await refresh();
      onDone();
      await navigate({ to: "/market" });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <input className="field" placeholder="What is it?" value={title} onChange={(event) => setTitle(event.target.value)} />
      <input className="field" inputMode="decimal" placeholder="Price" value={price} onChange={(event) => setPrice(event.target.value)} />
      <textarea className="field min-h-20" placeholder="Details" value={details} onChange={(event) => setDetails(event.target.value)} />
      <MediaField value={image} onChange={setImage} kind="image" />
      <button className="btn btn-primary w-full" disabled={save.isPending}>List it</button>
    </form>
  );
}

function MediaField({ value, onChange, kind }: { value: string; onChange: (value: string) => void; kind: "image" | "video" }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-2">
      <label className="btn btn-ghost w-full">
        {busy ? "Reading file…" : kind === "video" ? "Choose a short video" : "Choose a picture"}
        <input
          type="file"
          accept={kind === "video" ? "video/*" : "image/*"}
          className="sr-only"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            setBusy(true);
            try {
              onChange(kind === "video" ? await fileToVideoData(file) : await fileToImageData(file));
            } catch (error) {
              toast.error(messageOf(error));
            } finally {
              setBusy(false);
            }
          }}
        />
      </label>
      <input
        className="field"
        placeholder={kind === "video" ? "Or paste an https video link" : "Or paste an https image link"}
        value={value.startsWith("data:") ? "" : value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value.startsWith("data:image") ? <img src={value} alt="" className="h-32 w-full rounded-2xl object-cover" /> : null}
      {value && kind === "video" ? <p className="text-sm text-moss">Video ready.</p> : null}
    </div>
  );
}
