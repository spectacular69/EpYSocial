import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Mic, Paperclip, Phone, Send, Smile, Video, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Avatar, messageOf } from "@/components/brand";
import { CallSession } from "@/components/call-session";
import { dayKey, dayLabel, isActive, kindOfFile, receiptOf, restoredScrollTop, shouldFollowTail } from "@/lib/social/chat";
import { deleteMessage, listMessages, listThreads, reactToMessage, sendMessage, setTyping } from "@/lib/social/server";
import type { ChatMessage } from "@/lib/social/types";

export const Route = createFileRoute("/_app/messages/$conversationId")({ component: ThreadPage });

const EMOJI = ["❤️", "😂", "😮", "🌿", "👏", "🔥"];

type DraftFile = { url: string; kind: "image" | "video" | "audio" | "file"; name: string };
type Pending = DraftFile & { id: string; body: string; status: "sending" | "failed"; createdAt: string; replyBody: string | null };

function ThreadPage() {
  const { conversationId } = Route.useParams();
  const qc = useQueryClient();
  const frame = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const loadingOlder = useRef(false);
  const prevHeight = useRef(0);
  const prevTop = useRef(0);
  const sending = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const discard = useRef(false);
  const typedAt = useRef(0);
  const unreadMark = useRef<string | null | undefined>(undefined);
  const [body, setBody] = useState("");
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [more, setMore] = useState(false);
  const [olderDone, setOlderDone] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [reply, setReply] = useState<{ id: string; body: string } | null>(null);
  const [staged, setStaged] = useState<DraftFile | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [callKind, setCallKind] = useState<"audio" | "video" | null>(null);

  const thread = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: () => listMessages({ data: { id: conversationId } }),
    refetchInterval: 3000,
  });
  const threads = useQuery({ queryKey: ["threads"], queryFn: () => listThreads() });

  const messages = dedupe([...(more ? older : []), ...(thread.data?.messages ?? [])]);
  if (unreadMark.current === undefined && thread.data) unreadMark.current = thread.data.firstUnreadId;

  useEffect(() => {
    setOlder([]);
    setMore(false);
    setOlderDone(false);
    setPending([]);
    setReply(null);
    setBody("");
    unreadMark.current = undefined;
    follow.current = true;
  }, [conversationId]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const place = () => {
      const node = frame.current;
      if (!node) return;
      const keyboard = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      node.style.bottom = keyboard > 8 ? `${keyboard}px` : "";
    };
    place();
    viewport.addEventListener("resize", place);
    viewport.addEventListener("scroll", place);
    return () => {
      viewport.removeEventListener("resize", place);
      viewport.removeEventListener("scroll", place);
    };
  }, []);

  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    if (loadingOlder.current) {
      node.scrollTop = restoredScrollTop(prevTop.current, prevHeight.current, node.scrollHeight);
      loadingOlder.current = false;
      return;
    }
    if (follow.current) node.scrollTop = node.scrollHeight;
  }, [messages.length, pending.length, thread.data?.peerTyping]);

  const remove = useMutation({
    mutationFn: (id: string) => deleteMessage({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["messages", conversationId] }),
    onError: (error) => toast.error(messageOf(error)),
  });

  async function submit(text: string, file: DraftFile | null, replyTo: { id: string; body: string } | null) {
    const trimmed = text.trim();
    if ((!trimmed && !file) || sending.current) return;
    sending.current = true;
    follow.current = true;
    const localId = `local-${Date.now()}`;
    setPending((list) => [
      ...list,
      {
        id: localId,
        body: trimmed,
        url: file?.url ?? "",
        kind: file?.kind ?? "file",
        name: file?.name ?? "",
        status: "sending",
        createdAt: new Date().toISOString(),
        replyBody: replyTo?.body ?? null,
      },
    ]);
    setBody("");
    setStaged(null);
    setReply(null);
    setEmojiOpen(false);
    try {
      await sendMessage({
        data: {
          id: conversationId,
          body: trimmed,
          replyTo: replyTo?.id,
          attachmentUrl: file?.url,
          attachmentKind: file?.kind,
          attachmentName: file?.name,
          clientId: localId,
        },
      });
      setPending((list) => list.filter((item) => item.id !== localId));
      await qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      await qc.invalidateQueries({ queryKey: ["threads"] });
      await qc.invalidateQueries({ queryKey: ["badges"] });
    } catch (error) {
      setPending((list) => list.map((item) => (item.id === localId ? { ...item, status: "failed" } : item)));
      toast.error(messageOf(error));
    } finally {
      sending.current = false;
    }
  }

  async function loadOlder() {
    const node = scroller.current;
    const first = messages[0];
    if (!node || !first || olderDone || !thread.data?.hasOlder) return;
    prevHeight.current = node.scrollHeight;
    prevTop.current = node.scrollTop;
    loadingOlder.current = true;
    try {
      const page = await listMessages({ data: { id: conversationId, before: first.createdAt } });
      setOlder((current) => dedupe([...page.messages, ...current]));
      setMore(true);
      if (!page.hasOlder) setOlderDone(true);
    } catch (error) {
      loadingOlder.current = false;
      toast.error(messageOf(error));
    }
  }

  function noteTyping(value: string) {
    const now = Date.now();
    if (now - typedAt.current < 2000 && value) return;
    typedAt.current = now;
    void setTyping({ data: { id: conversationId, on: Boolean(value.trim()) } }).catch(() => undefined);
  }

  async function chooseFile(file: File) {
    if (file.size > 1_200_000) {
      toast.error("That file is too heavy. Try a smaller one.");
      return;
    }
    const url = await readFile(file);
    setStaged({ url, kind: kindOfFile(file.type), name: file.name });
  }

  async function toggleRecord() {
    if (recorder.current) {
      recorder.current.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        recorder.current = null;
        setRecording(false);
        if (discard.current) {
          discard.current = false;
          return;
        }
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        if (blob.size > 1_200_000) {
          toast.error("That recording is too long.");
          return;
        }
        void readBlob(blob).then((url) => submit("", { url, kind: "audio", name: "Voice note" }, reply));
      };
      rec.start();
      recorder.current = rec;
      setRecording(true);
    } catch (error) {
      toast.error(messageOf(error) || "The microphone is not available.");
    }
  }

  const peer = thread.data?.peer;
  const title = peer?.displayName || "Conversation";
  const active = isActive(thread.data?.peerSeenAt);
  const seen = thread.data?.peerSeenAt ? `Last seen ${new Date(thread.data.peerSeenAt).toLocaleString()}` : "No recent visit";
  const canOlder = Boolean(thread.data?.hasOlder) && !olderDone;

  return (
    <div ref={frame} className="fixed inset-x-0 top-16 z-30 flex flex-col overflow-hidden bg-paper bottom-[calc(5.6rem+env(safe-area-inset-bottom))] md:top-0 md:bottom-0 md:left-60">
      <header className="flex items-center gap-2 border-b border-line bg-paper px-2 py-2">
        <Link to="/messages" aria-label="All messages" className="btn-quiet"><ChevronLeft className="size-5" /></Link>
        <Avatar src={peer?.avatarUrl ?? null} name={title} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{title}</p>
          <p className="truncate text-xs text-muted">
            {thread.data?.peerTyping ? "Typing…" : active ? "Active now" : seen}
          </p>
        </div>
        <button type="button" className="btn-quiet" aria-label="Audio call" onClick={() => setCallKind("audio")}><Phone className="size-5" /></button>
        <button type="button" className="btn-quiet" aria-label="Video call" onClick={() => setCallKind("video")}><Video className="size-5" /></button>
      </header>
      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 py-3"
        onScroll={(event) => {
          const node = event.currentTarget;
          follow.current = shouldFollowTail(node.scrollHeight - node.scrollTop - node.clientHeight);
        }}
      >
        {canOlder ? (
          <button type="button" className="mx-auto mb-3 block text-sm font-semibold text-moss" onClick={() => void loadOlder()}>
            Earlier messages
          </button>
        ) : null}
        {thread.isLoading ? <p className="text-sm text-muted">Loading messages…</p> : null}
        {thread.isError ? <p className="text-sm text-danger">{messageOf(thread.error)}</p> : null}
        {messages.map((message, index) => {
          const previous = messages[index - 1];
          const showDay = !previous || dayKey(previous.createdAt) !== dayKey(message.createdAt);
          const receipt = receiptOf({
            mine: message.mine,
            deliveredAt: message.deliveredAt,
            createdAt: message.createdAt,
            peerReadAt: thread.data?.peerReadAt,
          });
          return (
            <div key={message.id}>
              {showDay ? <p className="my-3 text-center text-xs text-muted">{dayLabel(message.createdAt)}</p> : null}
              {message.id === unreadMark.current ? <p className="my-3 text-center text-xs font-semibold text-clay">New</p> : null}
              <MessageBubble
                message={message}
                receipt={receipt}
                open={menuId === message.id}
                onMenu={() => setMenuId((value) => (value === message.id ? null : message.id))}
                onReply={() => { setReply({ id: message.id, body: message.body || message.attachmentName || "Attachment" }); setMenuId(null); }}
                onDelete={() => { setMenuId(null); remove.mutate(message.id); }}
                onReact={(emoji) => {
                  setMenuId(null);
                  void reactToMessage({ data: { id: message.id, emoji } })
                    .then(() => qc.invalidateQueries({ queryKey: ["messages", conversationId] }))
                    .catch((error: unknown) => toast.error(messageOf(error)));
                }}
                onCopy={() => {
                  void navigator.clipboard.writeText(message.body || message.attachmentUrl || "").then(() => toast.success("Copied"));
                  setMenuId(null);
                }}
                threads={(threads.data ?? []).filter((item) => item.id !== conversationId)}
                onForward={(target) => {
                  setMenuId(null);
                  void sendMessage({
                    data: {
                      id: target,
                      body: message.body,
                      attachmentUrl: message.attachmentUrl ?? undefined,
                      attachmentKind: message.attachmentKind,
                      attachmentName: message.attachmentName,
                    },
                  }).then(() => toast.success("Forwarded")).catch((error: unknown) => toast.error(messageOf(error)));
                }}
              />
            </div>
          );
        })}
        {pending.map((item) => (
          <div key={item.id} className="mb-2 flex justify-end">
            <div className="max-w-[80%] rounded-2xl bg-clay px-3 py-2 text-clay-ink">
              {item.replyBody ? <p className="mb-1 border-l-2 border-clay-ink/50 pl-2 text-xs">Replying: {item.replyBody}</p> : null}
              {item.url ? <Attachment url={item.url} kind={item.kind} name={item.name} /> : null}
              {item.body ? <p className="whitespace-pre-wrap break-words">{item.body}</p> : null}
              <p className="mt-1 text-xs">{item.status === "sending" ? "Sending" : "Not sent"}</p>
              {item.status === "failed" ? (
                <button type="button" className="text-xs underline" onClick={() => submit(item.body, item.url ? item : null, null)}>Try again</button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
      <form
        className="border-t border-line bg-paper px-3 py-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(body, staged, reply);
        }}
      >
        {reply ? (
          <p className="mb-2 flex items-center justify-between text-xs text-muted">
            <span className="truncate">Replying to {reply.body}</span>
            <button type="button" aria-label="Cancel reply" onClick={() => setReply(null)}><X className="size-4" /></button>
          </p>
        ) : null}
        {staged ? (
          <p className="mb-2 flex items-center justify-between text-xs text-muted">
            <span className="truncate">{staged.name}</span>
            <button type="button" aria-label="Remove attachment" onClick={() => setStaged(null)}><X className="size-4" /></button>
          </p>
        ) : null}
        {emojiOpen ? (
          <div className="mb-2 flex gap-2">
            {EMOJI.map((emoji) => (
              <button key={emoji} type="button" className="text-xl" onClick={() => setBody((value) => value + emoji)}>{emoji}</button>
            ))}
          </div>
        ) : null}
        <div className="flex items-end gap-2">
          <button type="button" className="btn-quiet" aria-label="Emoji" onClick={() => setEmojiOpen((value) => !value)}><Smile className="size-5" /></button>
          <button type="button" className="btn-quiet" aria-label="Attach a file" onClick={() => fileRef.current?.click()}><Paperclip className="size-5" /></button>
          <input ref={fileRef} type="file" accept="image/*,video/*,audio/*,.pdf,.txt" className="hidden" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void chooseFile(file);
          }} />
          <textarea
            className="field max-h-36 min-h-11 flex-1 resize-none"
            rows={1}
            value={body}
            placeholder="Write a private note"
            onChange={(event) => {
              setBody(event.target.value);
              noteTyping(event.target.value);
              event.target.style.height = "auto";
              event.target.style.height = `${Math.min(event.target.scrollHeight, 144)}px`;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submit(body, staged, reply);
              }
            }}
          />
          {body.trim() || staged ? (
            <button className="btn btn-primary" aria-label="Send" disabled={sending.current}><Send className="size-4" /></button>
          ) : (
            <button type="button" className={`btn ${recording ? "btn-primary" : "btn-ghost"}`} aria-label={recording ? "Stop recording" : "Record a voice note"} onClick={() => void toggleRecord()}>
              <Mic className="size-4" />
            </button>
          )}
        </div>
        {recording ? (
          <button type="button" className="mt-2 text-xs text-danger" onClick={() => { discard.current = true; recorder.current?.stop(); }}>
            Cancel recording
          </button>
        ) : null}
      </form>
      <CallSession conversationId={conversationId} peerName={title} request={callKind} onRequestHandled={() => setCallKind(null)} />
    </div>
  );
}

function MessageBubble({
  message,
  receipt,
  open,
  onMenu,
  onReply,
  onDelete,
  onReact,
  onCopy,
  onForward,
  threads,
}: {
  message: ChatMessage;
  receipt: string | null;
  open: boolean;
  onMenu: () => void;
  onReply: () => void;
  onDelete: () => void;
  onReact: (emoji: string) => void;
  onCopy: () => void;
  onForward: (conversationId: string) => void;
  threads: { id: string; title: string }[];
}) {
  const [forward, setForward] = useState(false);
  return (
    <div className={`mb-2 flex ${message.mine ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[80%] rounded-2xl px-3 py-2 ${message.mine ? "bg-clay text-clay-ink" : "border border-line bg-card"}`}>
        {!message.mine ? <p className="text-xs font-semibold">{message.senderName}</p> : null}
        {message.replyBody ? <p className="mb-1 border-l-2 border-current/40 pl-2 text-xs opacity-80">{message.replyBody}</p> : null}
        {message.attachmentUrl ? <Attachment url={message.attachmentUrl} kind={message.attachmentKind} name={message.attachmentName} /> : null}
        {message.body ? <p className="whitespace-pre-wrap break-words">{message.body}</p> : null}
        <p className={`mt-1 text-xs ${message.mine ? "text-clay-ink/80" : "text-muted"}`}>
          {new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          {receipt ? ` · ${receipt}` : ""}
        </p>
        {message.reactions.length ? (
          <p className="mt-1 text-xs">{message.reactions.map((item) => `${item.emoji} ${item.count}`).join("  ")}</p>
        ) : null}
        <button type="button" className="text-xs underline" onClick={onMenu}>{open ? "Close" : "More"}</button>
        {open ? (
          <div className="mt-1 grid gap-1 text-xs">
            <div className="flex gap-1">{EMOJI.map((emoji) => <button key={emoji} type="button" onClick={() => onReact(emoji)}>{emoji}</button>)}</div>
            <button type="button" onClick={onReply}>Reply</button>
            <button type="button" onClick={onCopy}>Copy</button>
            <button type="button" onClick={() => setForward((value) => !value)}>Forward</button>
            {message.mine ? <button type="button" onClick={onDelete}>Delete</button> : null}
            {forward ? threads.map((item) => (
              <button key={item.id} type="button" onClick={() => onForward(item.id)}>{item.title}</button>
            )) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Attachment({ url, kind, name }: { url: string; kind: string; name: string }) {
  if (kind === "image") return <img src={url} alt={name || "Image"} className="mb-1 max-h-64 rounded-xl object-cover" />;
  if (kind === "video") return <video src={url} controls playsInline className="mb-1 max-h-64 rounded-xl" />;
  if (kind === "audio") return <audio src={url} controls className="mb-1 w-full" />;
  return <a href={url} download={name || "file"} className="mb-1 block text-sm underline">{name || "File"}</a>;
}

function dedupe(messages: ChatMessage[]) {
  const seen = new Set<string>();
  return messages.filter((message) => {
    if (seen.has(message.id)) return false;
    seen.add(message.id);
    return true;
  });
}

function readFile(file: File) {
  return readBlob(file);
}

function readBlob(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("That file couldn't be read."));
    reader.readAsDataURL(blob);
  });
}
