import type { Sql } from "@/lib/db";

type Prefs = {
  push_enabled: boolean;
  likes: boolean;
  comments: boolean;
  follows: boolean;
  messages: boolean;
  mentions: boolean;
  stories: boolean;
};

const DEFAULT_PREFS: Prefs = {
  push_enabled: true,
  likes: true,
  comments: true,
  follows: true,
  messages: true,
  mentions: true,
  stories: true,
};

function category(kind: string): keyof Prefs | "always" {
  if (kind === "like" || kind === "reel_like" || kind === "comment_like") return "likes";
  if (kind === "comment" || kind === "reel_comment" || kind === "comment_reply") return "comments";
  if (kind === "follow" || kind === "friend" || kind === "friend_request") return "follows";
  if (kind === "message" || kind === "message_reaction") return "messages";
  if (kind === "mention") return "mentions";
  if (kind === "story") return "stories";
  return "always";
}

export async function noticeAllowed(sql: Sql, userId: string, kind: string) {
  const group = category(kind);
  if (group === "always") return true;
  const rows = await sql<Prefs>`
    select push_enabled, likes, comments, follows, messages, mentions, stories
    from notification_prefs where user_id = ${userId}
  `;
  const prefs = rows[0] ?? DEFAULT_PREFS;
  return Boolean(prefs[group]);
}

function destination(kind: string, entityId: string, actorUsername: string) {
  if (kind === "message" || kind === "message_reaction") return `/messages/${entityId}`;
  if (kind === "follow" || kind === "friend" || kind === "friend_request" || kind === "story") return `/u/${actorUsername}`;
  if (kind === "group") return "/groups";
  if (kind === "event") return "/events";
  if (kind === "verification") return "/verify";
  if (kind === "reel_like" || kind === "reel_comment") return "/reels";
  if (entityId) return `/p/${entityId}`;
  return "/notifications";
}

export async function deliverPush(
  sql: Sql,
  recipient: string,
  kind: string,
  preview: string,
  entityId: string,
) {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return;
  const prefs = await sql<Prefs>`
    select push_enabled, likes, comments, follows, messages, mentions, stories
    from notification_prefs where user_id = ${recipient}
  `;
  if (prefs[0] && prefs[0].push_enabled === false) return;
  const actor = await sql<{ username: string; display_name: string }>`
    select username, display_name from profiles where user_id = (
      select actor_id from notifications
      where recipient_id = ${recipient} and kind = ${kind} and entity_id = ${entityId}
      order by created_at desc limit 1
    )
  `;
  const subs = await sql<{ endpoint: string; p256dh: string; auth: string }>`
    select endpoint, p256dh, auth from push_subscriptions where user_id = ${recipient}
  `;
  if (!subs.length) return;
  const webpush = await import("web-push");
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:grove@epysocial.app", publicKey, privateKey);
  const name = actor[0]?.display_name || "Someone";
  const body = JSON.stringify({
    title: "£pY Social",
    body: `${name} ${preview}`.slice(0, 180),
    url: destination(kind, entityId, actor[0]?.username || ""),
  });
  await Promise.all(subs.map(async (sub) => {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        body,
      );
    } catch (error) {
      const status = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
      if (status === 404 || status === 410) {
        await sql`delete from push_subscriptions where endpoint = ${sub.endpoint}`;
      }
    }
  }));
}
