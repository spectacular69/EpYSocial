export type Receipt = "sending" | "failed" | "sent" | "delivered" | "read";

export function receiptOf(input: {
  mine: boolean;
  pending?: "sending" | "failed" | null;
  deliveredAt?: string | null;
  createdAt: string;
  peerReadAt?: string | null;
}): Receipt | null {
  if (!input.mine) return null;
  if (input.pending) return input.pending;
  if (input.peerReadAt && timeOf(input.peerReadAt) >= timeOf(input.createdAt)) return "read";
  if (input.deliveredAt) return "delivered";
  return "sent";
}

export function isActive(seenAt: string | null | undefined, now = Date.now()) {
  const seen = timeOf(seenAt);
  if (!seen) return false;
  return now - seen < 45_000;
}

export function isTyping(typingAt: string | null | undefined, now = Date.now()) {
  const typed = timeOf(typingAt);
  if (!typed) return false;
  return now - typed < 4_000;
}

export function shouldFollowTail(distanceFromBottom: number) {
  return distanceFromBottom < 80;
}

export function restoredScrollTop(previousTop: number, previousHeight: number, nextHeight: number) {
  return previousTop + Math.max(0, nextHeight - previousHeight);
}

export function dayKey(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function dayLabel(iso: string, now = new Date()) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const that = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = Math.round((start.getTime() - that.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export function kindOfFile(type: string): "image" | "video" | "audio" | "file" {
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  return "file";
}

function timeOf(value: string | null | undefined) {
  if (!value) return 0;
  const time = Date.parse(value);
  return Number.isNaN(time) ? 0 : time;
}
