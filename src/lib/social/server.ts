import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { deliverPush, noticeAllowed } from "@/lib/social/push.server";
import type { Sql } from "@/lib/db";
import {
  SECTIONS,
  clockMinutes,
  clampMinutes,
  type TimeDay,
  type TimePrefs,
  type TimeSection,
} from "@/lib/social/time";
import { isTyping } from "@/lib/social/chat";
import type {
  AiTurn,
  ChatMessage,
  Comment,
  FeedTab,
  GroupCard,
  GroveEvent,
  Listing,
  LiveNote,
  LiveRoom,
  Notice,
  Page,
  Post,
  Profile,
  Reel,
  Story,
  Thread,
} from "@/lib/social/types";

const TABS: FeedTab[] = ["foryou", "following", "friends", "communities"];

function fail(message: string): never {
  throw new Error(message);
}

function text(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function payload(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  return value.length > max ? value.slice(0, max) : value;
}

function boolish(value: unknown) {
  return value === true || value === "t" || value === "true" || value === 1;
}

function num(value: unknown) {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function str(value: unknown) {
  return value == null ? "" : String(value);
}

function emptyToNull(value: unknown) {
  const t = str(value).trim();
  return t ? t : null;
}

function id() {
  return crypto.randomUUID();
}

async function db() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

function safeHttps(value: string | null | undefined) {
  return value && value.startsWith("https://") ? value : null;
}

function importedName(name: string, email: string) {
  const trimmed = name.trim();
  if (trimmed && trimmed.toLowerCase() !== email.trim().toLowerCase()) return trimmed.slice(0, 60);
  const local = email.split("@")[0]?.trim() ?? "";
  return local.slice(0, 60);
}

async function ensureProfile(sql: Sql, userId: string) {
  const existing = await sql<{ user_id: string; display_name: string; username: string; avatar_url: string | null }>`
    select user_id, display_name, username, avatar_url from profiles where user_id = ${userId}
  `;
  const users = await sql<{ name: string; email: string; image: string | null }>`
    select name, email, image from "user" where id = ${userId}
  `;
  const user = users[0];
  if (!user) fail("Account not found.");
  const display = importedName(user.name || "", user.email);
  const image = safeHttps(user.image);
  if (existing.length) {
    const row = existing[0];
    const local = user.email.split("@")[0]?.trim().toLowerCase() ?? "";
    const current = row.display_name.trim().toLowerCase();
    const automatic = current === row.username.trim().toLowerCase() || current === local;
    const nextName = automatic && display && display !== row.display_name ? display : null;
    const nextImage = !row.avatar_url && image ? image : null;
    if (nextName || nextImage) {
      await sql`
        update profiles
        set display_name = ${nextName ?? row.display_name},
            avatar_url = ${nextImage ?? row.avatar_url}
        where user_id = ${userId}
      `;
    }
    return;
  }
  let base = (display || "member")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 16);
  if (base.length < 3) base = (`py${base}`).padEnd(3, "x");
  for (let i = 0; i < 6; i += 1) {
    const username = (i === 0 ? base : `${base}${Math.floor(1000 + Math.random() * 9000)}`).slice(0, 20);
    try {
      await sql`
        insert into profiles (user_id, username, display_name, avatar_url)
        values (${userId}, ${username}, ${display || username}, ${image})
      `;
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/unique|duplicate/i.test(message)) throw error;
      const again = await sql<{ user_id: string }>`select user_id from profiles where user_id = ${userId}`;
      if (again.length) return;
    }
  }
  fail("Could not open your grove. Try again.");
}

async function ready(userId: string) {
  const sql = await db();
  await ensureProfile(sql, userId);
  await settleFounder(sql, userId);
  return sql;
}

async function settleFounder(sql: Sql, userId: string) {
  const expected = (process.env.FOUNDER_EMAIL || "").trim().toLowerCase();
  if (!expected) return;
  const rows = await sql<{ email: string; role: string }>`
    select u.email, p.role
    from "user" u
    join profiles p on p.user_id = u.id
    where u.id = ${userId}
  `;
  const row = rows[0];
  if (!row || row.email.toLowerCase() !== expected || row.role === "founder") return;
  const taken = await sql<{ user_id: string }>`
    select user_id from profiles where username = 'epy' and user_id <> ${userId}
  `;
  if (taken.length) {
    await sql`update profiles set role = 'founder', badge = 'founder', display_name = '£pY' where user_id = ${userId}`;
  } else {
    await sql`
      update profiles set role = 'founder', badge = 'founder', display_name = '£pY', username = 'epy'
      where user_id = ${userId}
    `;
  }
}

async function isManager(sql: Sql, userId: string) {
  const rows = await sql<{ role: string }>`select role from profiles where user_id = ${userId}`;
  return rows[0]?.role === "founder" || rows[0]?.role === "admin";
}

async function notify(
  sql: Sql,
  recipient: string,
  actor: string,
  kind: string,
  entityId: string,
  preview: string,
) {
  if (!recipient || recipient === actor) return;
  const recent = await sql<{ id: string }>`
    select id from notifications
    where recipient_id = ${recipient} and actor_id = ${actor} and kind = ${kind} and entity_id = ${entityId}
      and created_at > now() - interval '2 minutes'
    limit 1
  `;
  if (recent.length) return;
  if (!(await noticeAllowed(sql, recipient, kind))) return;
  await sql`
    insert into notifications (id, recipient_id, actor_id, kind, entity_id, preview)
    values (${id()}, ${recipient}, ${actor}, ${kind}, ${entityId}, ${preview.slice(0, 180)})
  `;
  void deliverPush(sql, recipient, kind, preview.slice(0, 180), entityId).catch(() => undefined);
}

async function notifyMentions(sql: Sql, actor: string, body: string, entityId: string) {
  const names = new Set<string>();
  for (const match of body.matchAll(/@([a-z0-9_]{3,20})/gi)) names.add(match[1].toLowerCase());
  for (const username of names) {
    const rows = await sql<{ user_id: string }>`
      select user_id from profiles where lower(username) = ${username}
    `;
    if (rows[0]) await notify(sql, rows[0].user_id, actor, "mention", entityId, "mentioned you");
  }
}

async function notifyCommentThread(sql: Sql, actor: string, body: string, postId: string, postAuthorId: string) {
  const names = new Set<string>();
  for (const match of body.matchAll(/@([a-z0-9_]{3,20})/gi)) names.add(match[1].toLowerCase());
  for (const username of names) {
    const rows = await sql<{ user_id: string }>`
      select user_id from profiles where lower(username) = ${username}
    `;
    const userId = rows[0]?.user_id;
    if (!userId || userId === actor || userId === postAuthorId) continue;
    const commented = await sql<{ id: string }>`
      select id from comments where post_id = ${postId} and author_id = ${userId} and created_at < now() limit 1
    `;
    if (commented.length) await notify(sql, userId, actor, "comment_reply", postId, "replied to your comment");
    else await notify(sql, userId, actor, "mention", postId, "mentioned you");
  }
}

const SEE = `
(
  p.author_id = $1
  or (
    (
      pr.is_private = false
      or exists (select 1 from follows f where f.follower_id = $1 and f.following_id = p.author_id)
    )
    and (
      p.visibility = 'public'
      or (
        p.visibility = 'followers'
        and exists (select 1 from follows f where f.follower_id = $1 and f.following_id = p.author_id)
      )
      or (
        p.visibility = 'friends'
        and exists (
          select 1 from friendships fr
          where fr.status = 'accepted'
          and (
            (fr.requester_id = $1 and fr.addressee_id = p.author_id)
            or (fr.addressee_id = $1 and fr.requester_id = p.author_id)
          )
        )
      )
    )
    and (
      p.group_id is null
      or g.privacy = 'public'
      or exists (
        select 1 from group_members gm
        where gm.group_id = p.group_id and gm.user_id = $1 and gm.status = 'active'
      )
    )
    and not exists (
      select 1 from blocks b
      where (b.blocker_id = $1 and b.blocked_id = p.author_id)
         or (b.blocker_id = p.author_id and b.blocked_id = $1)
    )
  )
)
`;

const POST_SQL = `
  p.id, p.author_id, p.body,
  coalesce(p.media_url, '') as media_url,
  p.media_kind, p.visibility, p.group_id, p.repost_of,
  p.created_at::text as created_at,
  pr.username, pr.display_name, coalesce(pr.badge, 'none') as badge,
  coalesce(pr.avatar_url, '') as avatar_url,
  coalesce(g.name, '') as group_name,
  coalesce(g.slug, '') as group_slug,
  (select count(*)::int from post_likes l where l.post_id = p.id) as like_count,
  (select count(*)::int from comments c where c.post_id = p.id) as comment_count,
  (select count(*)::int from posts r where r.repost_of = p.id) as repost_count,
  exists(select 1 from post_likes l where l.post_id = p.id and l.user_id = $1) as liked,
  exists(select 1 from post_saves s where s.post_id = p.id and s.user_id = $1) as saved,
  exists(select 1 from follows f where f.follower_id = $1 and f.following_id = p.author_id) as following_author
`;

type PostRow = {
  id: string;
  author_id: string;
  body: string;
  media_url: string;
  media_kind: string;
  visibility: string;
  group_id: string | null;
  repost_of: string | null;
  created_at: string;
  username: string;
  display_name: string;
  badge: string;
  avatar_url: string;
  group_name: string;
  group_slug: string;
  like_count: number;
  comment_count: number;
  repost_count: number;
  liked: boolean;
  saved: boolean;
  following_author: boolean;
};

function kindOf(value: string): Post["mediaKind"] {
  return value === "image" || value === "video" ? value : "none";
}

function badgeOf(value: string): Profile["badge"] {
  if (value === "blue" || value === "gold" || value === "founder") return value;
  return "none";
}

function visibilityOf(value: string): Post["visibility"] {
  return value === "followers" || value === "friends" ? value : "public";
}

function rowToPost(row: PostRow): Post {
  return {
    id: row.id,
    authorId: row.author_id,
    username: row.username,
    displayName: row.display_name,
    badge: badgeOf(row.badge),
    avatarUrl: emptyToNull(row.avatar_url),
    body: row.body,
    mediaUrl: emptyToNull(row.media_url),
    mediaKind: kindOf(row.media_kind),
    visibility: visibilityOf(row.visibility),
    groupId: row.group_id,
    groupName: emptyToNull(row.group_name),
    groupSlug: emptyToNull(row.group_slug),
    createdAt: str(row.created_at),
    likeCount: num(row.like_count),
    commentCount: num(row.comment_count),
    repostCount: num(row.repost_count),
    liked: boolish(row.liked),
    saved: boolish(row.saved),
    followingAuthor: boolish(row.following_author),
    poll: null,
    repostOf: null,
    repostUnavailable: false,
  };
}

function cursorOf(items: { createdAt: string; id: string }[], limit: number) {
  if (items.length < limit) return null;
  const last = items[items.length - 1];
  return `${last.createdAt}|${last.id}`;
}

function parseCursor(cursor: string | null) {
  if (!cursor) return null;
  const cut = cursor.lastIndexOf("|");
  if (cut <= 0) return null;
  return { at: cursor.slice(0, cut), id: cursor.slice(cut + 1) };
}

function cleanMedia(url: string, kind: "image" | "video" | "none") {
  if (!url) return null;
  if (url.startsWith("data:")) {
    if (url.length > 1_600_000) fail("That file is too heavy. Try a smaller one.");
    if (kind === "image" && !url.startsWith("data:image/")) fail("Use an image file.");
    if (kind === "video" && !url.startsWith("data:video/")) fail("Use a video file.");
    return url;
  }
  if (!/^https?:\/\//i.test(url)) fail("Use a file, or an https link.");
  return url.slice(0, 2000);
}

function cleanLink(value: string) {
  if (!value) return "";
  if (!/^https?:\/\//i.test(value)) fail("Links need to start with https://");
  return value.slice(0, 300);
}

function usernameOf(value: string) {
  const username = value.toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    fail("Usernames are 3–20 letters, numbers, or underscores.");
  }
  return username;
}

type ProfileRow = {
  user_id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string;
  cover_url: string;
  location: string;
  website: string;
  account_type: string;
  is_private: boolean;
  created_at: string;
  followers: number;
  following: number;
  post_count: number;
  likes_received: number;
  is_following: boolean;
  follows_me: boolean;
  blocked_by_me: boolean;
  blocked_me: boolean;
  badge: string;
};

async function friendStatus(sql: Sql, me: string, other: string): Promise<Profile["friendStatus"]> {
  if (me === other) return "none";
  const rows = await sql.query<{ requester_id: string; status: string }>(
    `select requester_id, status from friendships
     where (requester_id = $1 and addressee_id = $2)
        or (requester_id = $2 and addressee_id = $1)
     limit 1`,
    [me, other],
  );
  const row = rows[0];
  if (!row) return "none";
  if (row.status === "accepted") return "friends";
  return row.requester_id === me ? "pending_out" : "pending_in";
}

function mapProfile(row: ProfileRow, me: string, status: Profile["friendStatus"], email: string | null): Profile {
  const account = row.account_type;
  return {
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio,
    avatarUrl: emptyToNull(row.avatar_url),
    coverUrl: emptyToNull(row.cover_url),
    location: row.location,
    website: row.website,
    accountType: account === "creator" || account === "business" ? account : "personal",
    isPrivate: boolish(row.is_private),
    createdAt: str(row.created_at),
    followers: num(row.followers),
    following: num(row.following),
    postCount: num(row.post_count),
    likesReceived: num(row.likes_received),
    isMe: row.user_id === me,
    isFollowing: boolish(row.is_following),
    followsMe: boolish(row.follows_me),
    friendStatus: status,
    blockedByMe: boolish(row.blocked_by_me),
    blockedMe: boolish(row.blocked_me),
    badge: badgeOf(row.badge),
    email,
  };
}

async function loadProfile(sql: Sql, me: string, whereSql: string, params: unknown[]) {
  const rows = await sql.query<ProfileRow>(
    `select pr.user_id, pr.username, pr.display_name, pr.bio,
            coalesce(pr.avatar_url, '') as avatar_url,
            coalesce(pr.cover_url, '') as cover_url,
            pr.location, pr.website, pr.account_type, pr.is_private,
            pr.created_at::text as created_at,
            (select count(*)::int from follows f where f.following_id = pr.user_id) as followers,
            (select count(*)::int from follows f where f.follower_id = pr.user_id) as following,
            (select count(*)::int from posts p where p.author_id = pr.user_id) as post_count,
            (select count(*)::int from post_likes l join posts p on p.id = l.post_id where p.author_id = pr.user_id) as likes_received,
            exists(select 1 from follows f where f.follower_id = $1 and f.following_id = pr.user_id) as is_following,
            exists(select 1 from follows f where f.follower_id = pr.user_id and f.following_id = $1) as follows_me,
            exists(select 1 from blocks b where b.blocker_id = $1 and b.blocked_id = pr.user_id) as blocked_by_me,
            exists(select 1 from blocks b where b.blocker_id = pr.user_id and b.blocked_id = $1) as blocked_me,
            coalesce(pr.badge, 'none') as badge
     from profiles pr
     where ${whereSql}
     limit 1`,
    [me, ...params],
  );
  const row = rows[0];
  if (!row) return null;
  const status = await friendStatus(sql, me, row.user_id);
  let email: string | null = null;
  if (row.user_id === me) {
    const users = await sql<{ email: string }>`select email from "user" where id = ${me}`;
    email = users[0]?.email ?? null;
  }
  return mapProfile(row, me, status, email);
}

async function postsWhere(
  sql: Sql,
  me: string,
  build: (ph: (value: unknown) => string) => string,
  limit = 12,
  depth = 0,
): Promise<Page<Post>> {
  const values: unknown[] = [me];
  const ph = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  const extra = build(ph);
  values.push(limit);
  const rows = await sql.query<PostRow>(
    `select ${POST_SQL}
     from posts p
     join profiles pr on pr.user_id = p.author_id
     left join groups g on g.id = p.group_id
     where ${SEE} and (${extra})
     order by p.created_at desc, p.id desc
     limit $${values.length}`,
    values,
  );
  let posts = rows.map(rowToPost);
  if (posts.length) {
    const ids = posts.map((post) => post.id);
    const inPh = ids.map((_, i) => `$${i + 1}`).join(", ");
    const options = await sql.query<{ id: string; post_id: string; label: string; votes: number }>(
      `select o.id, o.post_id, o.label,
              (select count(*)::int from poll_votes v where v.option_id = o.id) as votes
       from poll_options o where o.post_id in (${inPh}) order by o.position`,
      ids,
    );
    const mine = await sql.query<{ post_id: string; option_id: string }>(
      `select post_id, option_id from poll_votes where user_id = $${ids.length + 1} and post_id in (${inPh})`,
      [...ids, me],
    );
    const polls = new Map<string, NonNullable<Post["poll"]>>();
    for (const option of options) {
      const poll = polls.get(option.post_id) ?? { options: [], myOptionId: null };
      poll.options.push({ id: option.id, label: option.label, votes: num(option.votes) });
      polls.set(option.post_id, poll);
    }
    for (const vote of mine) {
      const poll = polls.get(vote.post_id);
      if (poll) poll.myOptionId = vote.option_id;
    }
    const repostIds = [...new Set(posts.map((post) => {
      const raw = rows.find((row) => row.id === post.id)?.repost_of;
      return raw || null;
    }).filter((value): value is string => Boolean(value)))];
    let originals = new Map<string, Post>();
    if (depth === 0 && repostIds.length) {
      const nested = await postsWhere(
        sql,
        me,
        (add) => `p.id in (${repostIds.map((value) => add(value)).join(",")})`,
        repostIds.length,
        1,
      );
      originals = new Map(nested.items.map((post) => [post.id, { ...post, repostOf: null }]));
    }
    posts = posts.map((post) => {
      const raw = rows.find((row) => row.id === post.id);
      const repostId = raw?.repost_of || null;
      return {
        ...post,
        poll: polls.get(post.id) ?? null,
        repostOf: repostId ? originals.get(repostId) ?? null : null,
        repostUnavailable: Boolean(repostId && !originals.get(repostId ?? "")),
      };
    });
  }
  return { items: posts, nextCursor: cursorOf(posts, limit) };
}

function tabSql(tab: FeedTab) {
  if (tab === "following") {
    return `exists (select 1 from follows f where f.follower_id = $1 and f.following_id = p.author_id)`;
  }
  if (tab === "friends") {
    return `exists (
      select 1 from friendships fr
      where fr.status = 'accepted'
      and ((fr.requester_id = $1 and fr.addressee_id = p.author_id)
        or (fr.addressee_id = $1 and fr.requester_id = p.author_id))
    )`;
  }
  if (tab === "communities") {
    return `p.group_id is not null and exists (
      select 1 from group_members gm
      where gm.group_id = p.group_id and gm.user_id = $1 and gm.status = 'active'
    )`;
  }
  return "true";
}

async function memberOf(sql: Sql, conversationId: string, userId: string) {
  const rows = await sql.query<{ user_id: string }>(
    `select user_id from conversation_members where conversation_id = $1 and user_id = $2`,
    [conversationId, userId],
  );
  if (!rows.length) fail("That conversation isn't yours.");
}

export const getMe = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Profile> => {
    const sql = await ready(context.userId);
    const profile = await loadProfile(sql, context.userId, "pr.user_id = $2", [context.userId]);
    if (!profile) fail("Profile missing.");
    return { ...profile, canManage: await isManager(sql, context.userId) };
  });

export const getBadges = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await ready(context.userId);
    const notes = await sql.query<{ count: number }>(
      `select count(*)::int as count from notifications where recipient_id = $1 and read_at is null`,
      [context.userId],
    );
    const mail = await sql.query<{ count: number }>(
      `select count(*)::int as count
       from messages m
       join conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = $1
       where m.sender_id <> $1
         and m.created_at > coalesce(cm.last_read_at, 'epoch')`,
      [context.userId],
    );
    return { notifications: num(notes[0]?.count), messages: num(mail[0]?.count) };
  });

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    displayName: string;
    username: string;
    bio: string;
    location: string;
    website: string;
    accountType: string;
    isPrivate: boolean;
    avatarUrl: string | null;
    coverUrl: string | null;
  }) => {
    const displayName = text(input?.displayName, 60);
    if (displayName.length < 1) fail("Add a name.");
    return {
      displayName,
      username: usernameOf(text(input?.username, 20)),
      bio: text(input?.bio, 280),
      location: text(input?.location, 80),
      website: cleanLink(text(input?.website, 300)),
      accountType: input?.accountType === "creator" || input?.accountType === "business" ? input.accountType : "personal",
      isPrivate: Boolean(input?.isPrivate),
      avatarUrl: input?.avatarUrl ? cleanMedia(input.avatarUrl, "image") : null,
      coverUrl: input?.coverUrl ? cleanMedia(input.coverUrl, "image") : null,
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const taken = await sql<{ user_id: string }>`
      select user_id from profiles where username = ${data.username} and user_id <> ${context.userId}
    `;
    if (taken.length) fail("That username is taken.");
    if (data.username === "epy") {
      const role = await sql<{ role: string }>`select role from profiles where user_id = ${context.userId}`;
      if (role[0]?.role !== "founder") fail("That name is reserved.");
    }
    await sql`
      update profiles set
        display_name = ${data.displayName},
        username = ${data.username},
        bio = ${data.bio},
        location = ${data.location},
        website = ${data.website},
        account_type = ${data.accountType},
        is_private = ${data.isPrivate},
        avatar_url = ${data.avatarUrl},
        cover_url = ${data.coverUrl}
      where user_id = ${context.userId}
    `;
    const profile = await loadProfile(sql, context.userId, "pr.user_id = $2", [context.userId]);
    if (!profile) fail("Profile missing.");
    return profile;
  });

const VERIFICATION_SQL = `
  select v.id, v.user_id, pr.username, pr.display_name, v.kind, v.legal_name, v.website,
         v.explanation, v.status, v.decision_note, v.created_at::text as created_at
  from verification_requests v
  join profiles pr on pr.user_id = v.user_id
`;

type VerificationRow = {
  id: string;
  user_id: string;
  username: string;
  display_name: string;
  kind: string;
  legal_name: string;
  website: string;
  explanation: string;
  status: string;
  decision_note: string;
  created_at: string;
};

function mapVerification(row: VerificationRow) {
  const kind = row.kind === "organization" ? "organization" as const : "individual" as const;
  const status = row.status === "info" || row.status === "approved" || row.status === "rejected" || row.status === "appeal"
    ? row.status
    : "pending" as const;
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    displayName: row.display_name,
    kind,
    legalName: row.legal_name,
    website: row.website,
    explanation: row.explanation,
    status,
    decisionNote: row.decision_note,
    createdAt: str(row.created_at),
  };
}

async function latestVerification(sql: Sql, userId: string) {
  const rows = await sql.query<VerificationRow>(
    `${VERIFICATION_SQL} where v.user_id = $1 order by v.created_at desc limit 1`,
    [userId],
  );
  return rows[0] ? mapVerification(rows[0]) : null;
}

export const myVerification = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await ready(context.userId);
    return latestVerification(sql, context.userId);
  });

export const submitVerification = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { kind: string; legalName: string; website: string; explanation: string; appeal: boolean }) => {
    const kind = input?.kind === "organization" ? "organization" : "individual";
    const legalName = text(input?.legalName, 80);
    const explanation = text(input?.explanation, 800);
    if (legalName.length < 2) fail("Add the name on the application.");
    if (explanation.length < 12) fail("Tell us why this account should be verified.");
    return {
      kind,
      legalName,
      website: cleanLink(text(input?.website, 300)),
      explanation,
      appeal: Boolean(input?.appeal),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const me = await loadProfile(sql, context.userId, "pr.user_id = $2", [context.userId]);
    if (!me) fail("Profile missing.");
    if (me.badge === "founder") fail("The founder mark is not requested.");
    const latest = await latestVerification(sql, context.userId);
    if (latest && (latest.status === "pending" || latest.status === "appeal")) fail("Your application is already in review.");
    if (data.appeal && latest?.status !== "rejected") fail("There is no rejection to appeal.");
    const status = data.appeal ? "appeal" : "pending";
    await sql`
      insert into verification_requests (id, user_id, kind, legal_name, website, explanation, status)
      values (${id()}, ${context.userId}, ${data.kind}, ${data.legalName}, ${data.website}, ${data.explanation}, ${status})
    `;
    return latestVerification(sql, context.userId);
  });

export const listVerifications = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await ready(context.userId);
    if (!(await isManager(sql, context.userId))) fail("That desk is closed.");
    const rows = await sql.query<VerificationRow>(
      `${VERIFICATION_SQL} where v.status in ('pending', 'info', 'appeal') order by v.created_at asc limit 40`,
      [],
    );
    return rows.map(mapVerification);
  });

export const decideVerification = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; action: string; note: string }) => {
    const action = ["approve", "reject", "info", "revoke"].includes(input?.action) ? input.action : "";
    if (!action) fail("Choose a decision.");
    return { id: text(input?.id, 80), action, note: text(input?.note, 400) };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    if (!(await isManager(sql, context.userId))) fail("That desk is closed.");
    if ((data.action === "reject" || data.action === "info" || data.action === "revoke") && data.note.length < 3) {
      fail("Write the reason.");
    }
    const rows = await sql.query<VerificationRow>(`${VERIFICATION_SQL} where v.id = $1`, [data.id]);
    const row = rows[0] ? mapVerification(rows[0]) : null;
    if (!row) fail("That application is gone.");
    const target = await sql<{ role: string }>`select role from profiles where user_id = ${row.userId}`;
    if (target[0]?.role === "founder") fail("The founder mark cannot be changed here.");
    if (data.action === "approve") {
      const badge = row.kind === "organization" ? "gold" : "blue";
      await sql`update profiles set badge = ${badge} where user_id = ${row.userId}`;
      await sql`update verification_requests set status = 'approved', decision_note = ${data.note}, decided_by = ${context.userId}, updated_at = now() where id = ${row.id}`;
    } else if (data.action === "revoke") {
      await sql`update profiles set badge = 'none' where user_id = ${row.userId} and badge <> 'founder'`;
      await sql`update verification_requests set status = 'rejected', decision_note = ${data.note}, decided_by = ${context.userId}, updated_at = now() where id = ${row.id}`;
    } else if (data.action === "info") {
      await sql`update verification_requests set status = 'info', decision_note = ${data.note}, decided_by = ${context.userId}, updated_at = now() where id = ${row.id}`;
    } else {
      await sql`update verification_requests set status = 'rejected', decision_note = ${data.note}, decided_by = ${context.userId}, updated_at = now() where id = ${row.id}`;
    }
    await sql`
      insert into admin_log (id, actor_id, action, target_id, note)
      values (${id()}, ${context.userId}, ${`verification_${data.action}`}, ${row.id}, ${data.note})
    `;
    const preview = data.action === "approve"
      ? "Your verification was approved."
      : data.action === "info"
        ? "Verification needs more information."
        : data.action === "revoke"
          ? "Your verification was revoked."
          : "Your verification was not approved.";
    await notify(sql, row.userId, context.userId, "verification", row.id, data.note || preview);
    return { ok: true as const };
  });

export const getProfile = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { username: string }) => ({ username: text(input?.username, 20).toLowerCase() }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const profile = await loadProfile(sql, context.userId, "lower(pr.username) = $2", [data.username]);
    if (!profile) fail("No one by that name.");
    return profile;
  });

export const listFeed = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { tab: string; cursor: string | null }) => {
    const tab = TABS.includes(input?.tab as FeedTab) ? (input.tab as FeedTab) : "foryou";
    return { tab, cursor: text(input?.cursor, 80) || null };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const cursor = parseCursor(data.cursor);
    return postsWhere(sql, context.userId, (ph) => {
      const bits = [tabSql(data.tab)];
      if (cursor) bits.push(`(p.created_at, p.id) < (${ph(cursor.at)}::timestamptz, ${ph(cursor.id)})`);
      return bits.join(" and ");
    });
  });

export const getPost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const page = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(data.id)}`, 1);
    if (!page.items[0]) fail("That post isn't available.");
    return page.items[0];
  });

export const createPost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    body: string;
    mediaUrl: string;
    mediaKind: string;
    visibility: string;
    groupId: string | null;
    repostOf: string | null;
    poll: string[];
  }) => {
    const mediaKind = input?.mediaKind === "image" || input?.mediaKind === "video" ? input.mediaKind : "none";
    const poll = Array.isArray(input?.poll) ? input.poll.map((item) => text(item, 60)).filter(Boolean).slice(0, 4) : [];
    const body = text(input?.body, 4000);
    if (!body && mediaKind === "none" && !input?.repostOf && poll.length === 0) fail("Write something, or add a picture.");
    if (poll.length === 1) fail("A poll needs at least two choices.");
    return {
      body,
      mediaUrl: cleanMedia(text(input?.mediaUrl, 1_700_000), mediaKind),
      mediaKind,
      visibility: visibilityOf(text(input?.visibility, 20)),
      groupId: text(input?.groupId, 80) || null,
      repostOf: text(input?.repostOf, 80) || null,
      poll,
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    if (data.groupId) {
      const member = await sql<{ status: string }>`
        select status from group_members where group_id = ${data.groupId} and user_id = ${context.userId}
      `;
      if (member[0]?.status !== "active") fail("Join this grove before posting there.");
    }
    if (data.repostOf) {
      const visible = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(data.repostOf)}`, 1);
      if (!visible.items.length) fail("You can't repost that.");
    }
    const postId = id();
    await sql`
      insert into posts (id, author_id, body, media_url, media_kind, visibility, group_id, repost_of)
      values (
        ${postId}, ${context.userId}, ${data.body}, ${data.mediaUrl}, ${data.mediaKind},
        ${data.visibility}, ${data.groupId}, ${data.repostOf}
      )
    `;
    for (let i = 0; i < data.poll.length; i += 1) {
      await sql`
        insert into poll_options (id, post_id, label, position)
        values (${id()}, ${postId}, ${data.poll[i]}, ${i})
      `;
    }
    await notifyMentions(sql, context.userId, data.body, postId);
    if (data.repostOf) {
      const owner = await sql<{ author_id: string }>`select author_id from posts where id = ${data.repostOf}`;
      if (owner[0]) await notify(sql, owner[0].author_id, context.userId, "repost", data.repostOf, "reposted you");
    }
    const page = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(postId)}`, 1);
    return page.items[0];
  });

export const updatePost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; body: string; visibility: string }) => ({
    id: text(input?.id, 80),
    body: text(input?.body, 4000),
    visibility: visibilityOf(text(input?.visibility, 20)),
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql`
      update posts set body = ${data.body}, visibility = ${data.visibility}
      where id = ${data.id} and author_id = ${context.userId}
      returning id
    `;
    if (!rows.length) fail("You can only edit your own posts.");
    const page = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(data.id)}`, 1);
    return page.items[0];
  });

export const deletePost = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql`delete from posts where id = ${data.id} and author_id = ${context.userId} returning id`;
    if (!rows.length) fail("You can only remove your own posts.");
    return { ok: true as const };
  });

export const toggleLike = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const visible = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(data.id)}`, 1);
    const post = visible.items[0];
    if (!post) fail("That post isn't available.");
    if (post.liked) {
      await sql`delete from post_likes where user_id = ${context.userId} and post_id = ${data.id}`;
      return { liked: false };
    }
    await sql`insert into post_likes (user_id, post_id) values (${context.userId}, ${data.id}) on conflict do nothing`;
    await notify(sql, post.authorId, context.userId, "like", post.id, "liked your post");
    return { liked: true };
  });

export const toggleSave = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const visible = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(data.id)}`, 1);
    if (!visible.items[0]) fail("That post isn't available.");
    if (visible.items[0].saved) {
      await sql`delete from post_saves where user_id = ${context.userId} and post_id = ${data.id}`;
      return { saved: false };
    }
    await sql`insert into post_saves (user_id, post_id) values (${context.userId}, ${data.id}) on conflict do nothing`;
    return { saved: true };
  });

export const votePoll = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { postId: string; optionId: string }) => ({
    postId: text(input?.postId, 80),
    optionId: text(input?.optionId, 80),
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const visible = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(data.postId)}`, 1);
    if (!visible.items[0]?.poll) fail("That poll isn't available.");
    if (!visible.items[0].poll.options.some((option) => option.id === data.optionId)) fail("That choice isn't on this poll.");
    await sql`delete from poll_votes where post_id = ${data.postId} and user_id = ${context.userId}`;
    await sql`
      insert into poll_votes (post_id, option_id, user_id) values (${data.postId}, ${data.optionId}, ${context.userId})
    `;
    const page = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(data.postId)}`, 1);
    return page.items[0];
  });

export const listComments = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { postId: string }) => ({ postId: text(input?.postId, 80) }))
  .handler(async ({ context, data }): Promise<Comment[]> => {
    const sql = await ready(context.userId);
    const visible = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(data.postId)}`, 1);
    if (!visible.items.length) fail("That post isn't available.");
    const rows = await sql.query<{
      id: string;
      author_id: string;
      body: string;
      created_at: string;
      username: string;
      display_name: string;
      avatar_url: string;
      like_count: number;
      liked: boolean;
    }>(
      `select c.id, c.author_id, c.body, c.created_at::text as created_at,
              pr.username, pr.display_name, coalesce(pr.avatar_url, '') as avatar_url,
              (select count(*)::int from comment_likes cl where cl.comment_id = c.id) as like_count,
              exists(select 1 from comment_likes cl where cl.comment_id = c.id and cl.user_id = $2) as liked
       from comments c join profiles pr on pr.user_id = c.author_id
       where c.post_id = $1 order by c.created_at asc limit 80`,
      [data.postId, context.userId],
    );
    return rows.map((row) => ({
      id: row.id,
      postId: data.postId,
      authorId: row.author_id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: emptyToNull(row.avatar_url),
      body: row.body,
      createdAt: str(row.created_at),
      isMine: row.author_id === context.userId,
      liked: Boolean(row.liked),
      likeCount: Number(row.like_count) || 0,
    }));
  });

export const addComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { postId: string; body: string }) => {
    const body = text(input?.body, 1000);
    if (!body) fail("Write a comment first.");
    return { postId: text(input?.postId, 80), body };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const visible = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(data.postId)}`, 1);
    const post = visible.items[0];
    if (!post) fail("That post isn't available.");
    const commentId = id();
    await sql`
      insert into comments (id, post_id, author_id, body) values (${commentId}, ${data.postId}, ${context.userId}, ${data.body})
    `;
    await notify(sql, post.authorId, context.userId, "comment", post.id, data.body);
    await notifyCommentThread(sql, context.userId, data.body, post.id, post.authorId);
    return { id: commentId };
  });

export const deleteComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql`delete from comments where id = ${data.id} and author_id = ${context.userId} returning id`;
    if (!rows.length) fail("You can only remove your own comments.");
    return { ok: true as const };
  });

export const toggleCommentLike = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql<{ id: string; post_id: string; author_id: string }>`
      select id, post_id, author_id from comments where id = ${data.id}
    `;
    const comment = rows[0];
    if (!comment) fail("That comment is gone.");
    const visible = await postsWhere(sql, context.userId, (ph) => `p.id = ${ph(comment.post_id)}`, 1);
    if (!visible.items.length) fail("That post isn't available.");
    const existing = await sql<{ user_id: string }>`
      select user_id from comment_likes where user_id = ${context.userId} and comment_id = ${data.id}
    `;
    if (existing.length) {
      await sql`delete from comment_likes where user_id = ${context.userId} and comment_id = ${data.id}`;
      return { liked: false };
    }
    await sql`insert into comment_likes (user_id, comment_id) values (${context.userId}, ${data.id}) on conflict do nothing`;
    await notify(sql, comment.author_id, context.userId, "comment_like", comment.post_id, "liked your comment");
    return { liked: true };
  });

export const listStories = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Story[]> => {
    const sql = await ready(context.userId);
    const rows = await sql.query<{
      id: string;
      author_id: string;
      body: string;
      media_url: string;
      bg: string;
      created_at: string;
      username: string;
      display_name: string;
      avatar_url: string;
    }>(
      `select s.id, s.author_id, s.body, coalesce(s.media_url, '') as media_url, s.bg,
              s.created_at::text as created_at, pr.username, pr.display_name,
              coalesce(pr.avatar_url, '') as avatar_url
       from stories s join profiles pr on pr.user_id = s.author_id
       where s.expires_at > now()
         and (
           s.author_id = $1
           or pr.is_private = false
           or exists (select 1 from follows f where f.follower_id = $1 and f.following_id = s.author_id)
         )
         and not exists (
           select 1 from blocks b
           where (b.blocker_id = $1 and b.blocked_id = s.author_id)
              or (b.blocker_id = s.author_id and b.blocked_id = $1)
         )
       order by s.created_at desc
       limit 80`,
      [context.userId],
    );
    return rows.map((row) => ({
      id: row.id,
      authorId: row.author_id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: emptyToNull(row.avatar_url),
      body: row.body,
      mediaUrl: emptyToNull(row.media_url),
      bg: row.bg,
      createdAt: str(row.created_at),
    }));
  });

export const createStory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { body: string; mediaUrl: string; bg: string }) => {
    const body = text(input?.body, 240);
    const mediaUrl = cleanMedia(text(input?.mediaUrl, 1_700_000), input?.mediaUrl ? "image" : "none");
    if (!body && !mediaUrl) fail("Add words or a picture.");
    const bg = ["clay", "moss", "ink", "gold"].includes(input?.bg) ? input.bg : "clay";
    return { body, mediaUrl, bg };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const storyId = id();
    await sql`
      insert into stories (id, author_id, body, media_url, bg, expires_at)
      values (${storyId}, ${context.userId}, ${data.body}, ${data.mediaUrl}, ${data.bg}, now() + interval '24 hours')
    `;
    return { id: storyId };
  });

export const deleteStory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql`delete from stories where id = ${data.id} and author_id = ${context.userId} returning id`;
    if (!rows.length) fail("You can only remove your own story.");
    return { ok: true as const };
  });

function exploreCursor(raw: string) {
  const blank = { people: "", posts: "", groups: "", reels: "" };
  if (!raw) return blank;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      people: typeof parsed.people === "string" ? parsed.people : "",
      posts: typeof parsed.posts === "string" ? parsed.posts : "",
      groups: typeof parsed.groups === "string" ? parsed.groups : "",
      reels: typeof parsed.reels === "string" ? parsed.reels : "",
    };
  } catch {
    return blank;
  }
}

function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export const searchAll = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { q: string; kind: string; cursor?: string }) => {
    const kind = ["people", "posts", "groups", "reels"].includes(input?.kind) ? input.kind : "all";
    return { q: text(input?.q, 80).replace(/^#/, ""), kind, cursor: text(input?.cursor, 800) };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const q = data.q;
    const pattern = q ? likePattern(q) : "";
    const cursors = exploreCursor(data.cursor);
    const first = !data.cursor;
    const limit = data.kind === "all" ? 8 : 16;
    const me = context.userId;
    const want = (kind: string) => data.kind === "all" || data.kind === kind;
    const people: Profile[] = [];
    const posts: Post[] = [];
    const groups: GroupCard[] = [];
    const reels: Reel[] = [];
    let peopleNext = want("people") ? cursors.people || "" : "end";
    let postsNext = want("posts") ? cursors.posts || "" : "end";
    let groupsNext = want("groups") ? cursors.groups || "" : "end";
    let reelsNext = want("reels") ? cursors.reels || "" : "end";

    if (want("people") && cursors.people !== "end") {
      const values: unknown[] = [me];
      const ph = (value: unknown) => {
        values.push(value);
        return `$${values.length}`;
      };
      let where = `not exists (
        select 1 from blocks b
        where (b.blocker_id = $1 and b.blocked_id = pr.user_id)
           or (b.blocker_id = pr.user_id and b.blocked_id = $1)
      )`;
      if (q) {
        where += ` and (
          pr.username ilike ${ph(pattern)} escape '\\'
          or pr.display_name ilike ${ph(pattern)} escape '\\'
          or pr.bio ilike ${ph(pattern)} escape '\\'
        )`;
      } else {
        where += ` and (
          pr.is_private = false
          or pr.user_id = $1
          or exists (select 1 from follows f where f.follower_id = $1 and f.following_id = pr.user_id)
        )`;
      }
      const older = parseCursor(cursors.people);
      if (older) where += ` and (pr.created_at, pr.user_id) < (${ph(older.at)}::timestamptz, ${ph(older.id)})`;
      values.push(limit);
      const rows = await sql.query<{ username: string; user_id: string; created_at: string }>(
        `select pr.username, pr.user_id, pr.created_at::text as created_at
         from profiles pr
         where ${where}
         order by pr.created_at desc, pr.user_id desc
         limit $${values.length}`,
        values,
      );
      const loaded = await Promise.all(rows.map((row) => loadProfile(sql, me, "pr.username = $2", [row.username])));
      for (const profile of loaded) {
        if (profile && !profile.blockedByMe && !profile.blockedMe) people.push({ ...profile, email: profile.isMe ? profile.email : null });
      }
      const last = rows[rows.length - 1];
      peopleNext = rows.length < limit || !last ? "end" : `${last.created_at}|${last.user_id}`;
    }

    if (want("posts") && cursors.posts !== "end") {
      const older = parseCursor(cursors.posts);
      const page = await postsWhere(
        sql,
        me,
        (ph) => {
          const match = q
            ? `(p.body ilike ${ph(pattern)} escape '\\'
                or pr.username ilike ${ph(pattern)} escape '\\'
                or pr.display_name ilike ${ph(pattern)} escape '\\'
                or coalesce(g.name, '') ilike ${ph(pattern)} escape '\\')`
            : "true";
          const before = older ? `(p.created_at, p.id) < (${ph(older.at)}::timestamptz, ${ph(older.id)})` : "true";
          return `${match} and ${before}`;
        },
        limit,
      );
      posts.push(...page.items);
      postsNext = page.nextCursor ?? "end";
    }

    if (want("groups") && cursors.groups !== "end") {
      const found = await listGroupRows(sql, me, q ? pattern : null, limit, parseCursor(cursors.groups));
      groups.push(...found);
      const last = found[found.length - 1];
      groupsNext = found.length < limit || !last ? "end" : `${last.createdAt}|${last.id}`;
    }

    if (want("reels") && cursors.reels !== "end") {
      const older = parseCursor(cursors.reels);
      const page = await loadReels(
        sql,
        me,
        (ph) => {
          const match = q
            ? `(r.caption ilike ${ph(pattern)} escape '\\'
                or pr.username ilike ${ph(pattern)} escape '\\'
                or pr.display_name ilike ${ph(pattern)} escape '\\')`
            : "true";
          const before = older ? `(r.created_at, r.id) < (${ph(older.at)}::timestamptz, ${ph(older.id)})` : "true";
          return `${match} and ${before}`;
        },
        limit,
      );
      reels.push(...page.items);
      reelsNext = page.nextCursor ?? "end";
    }

    const events: GroveEvent[] = [];
    const listings: Listing[] = [];
    if (first && data.kind === "all") {
      const eventPattern = q ? pattern : null;
      const eventRows = await sql.query<{
        id: string;
        host_id: string;
        title: string;
        details: string;
        place: string;
        starts_at: string;
        cover_url: string;
        display_name: string;
        username: string;
        going: number;
        interested: number;
        mine: string | null;
      }>(
        `select e.id, e.host_id, e.title, e.details, e.place, e.starts_at::text as starts_at,
                coalesce(e.cover_url,'') as cover_url, pr.display_name, pr.username,
                (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'going') as going,
                (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'interested') as interested,
                (select status from event_rsvps r where r.event_id = e.id and r.user_id = $1) as mine
         from events e join profiles pr on pr.user_id = e.host_id
         where (
           pr.is_private = false
           or pr.user_id = $1
           or exists (select 1 from follows f where f.follower_id = $1 and f.following_id = pr.user_id)
         )
         and not exists (
           select 1 from blocks b
           where (b.blocker_id = $1 and b.blocked_id = e.host_id)
              or (b.blocker_id = e.host_id and b.blocked_id = $1)
         )
         and ($2::text is null or e.title ilike $2 escape '\\' or e.details ilike $2 escape '\\' or e.place ilike $2 escape '\\')
         order by e.starts_at asc
         limit 8`,
        [me, eventPattern],
      );
      for (const row of eventRows) {
        events.push({
          id: row.id,
          hostId: row.host_id,
          hostName: row.display_name,
          hostUsername: row.username,
          title: row.title,
          details: row.details,
          place: row.place,
          startsAt: str(row.starts_at),
          coverUrl: emptyToNull(row.cover_url),
          going: num(row.going),
          interested: num(row.interested),
          mine: row.mine === "going" || row.mine === "interested" ? row.mine : "none",
          isHost: row.host_id === me,
        });
      }
      const listingRows = await sql.query<{
        id: string;
        seller_id: string;
        title: string;
        details: string;
        price_cents: number;
        image_url: string;
        created_at: string;
        display_name: string;
        username: string;
      }>(
        `select l.id, l.seller_id, l.title, l.details, l.price_cents, coalesce(l.image_url,'') as image_url,
                l.created_at::text as created_at, pr.display_name, pr.username
         from listings l join profiles pr on pr.user_id = l.seller_id
         where (
           pr.is_private = false
           or pr.user_id = $1
           or exists (select 1 from follows f where f.follower_id = $1 and f.following_id = pr.user_id)
         )
         and not exists (
           select 1 from blocks b
           where (b.blocker_id = $1 and b.blocked_id = l.seller_id)
              or (b.blocker_id = l.seller_id and b.blocked_id = $1)
         )
         and ($2::text is null or l.title ilike $2 escape '\\' or l.details ilike $2 escape '\\')
         order by l.created_at desc
         limit 8`,
        [me, eventPattern],
      );
      for (const row of listingRows) {
        listings.push({
          id: row.id,
          sellerId: row.seller_id,
          sellerName: row.display_name,
          sellerUsername: row.username,
          title: row.title,
          details: row.details,
          priceCents: num(row.price_cents),
          imageUrl: emptyToNull(row.image_url),
          createdAt: str(row.created_at),
        });
      }
    }

    const nextState = { people: peopleNext, posts: postsNext, groups: groupsNext, reels: reelsNext };
    const next = Object.values(nextState).every((value) => value === "end") ? null : JSON.stringify(nextState);
    return { people, posts, groups, reels, events, listings, next };
  });

export const setFollow = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId: string; on: boolean }) => ({
    userId: text(input?.userId, 80),
    on: Boolean(input?.on),
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    if (data.userId === context.userId) fail("You already walk with yourself.");
    const target = await sql<{ user_id: string }>`select user_id from profiles where user_id = ${data.userId}`;
    if (!target.length) fail("That person isn't here.");
    if (data.on) {
      await sql`
        insert into follows (follower_id, following_id) values (${context.userId}, ${data.userId})
        on conflict do nothing
      `;
      await notify(sql, data.userId, context.userId, "follow", data.userId, "started following you");
    } else {
      await sql`delete from follows where follower_id = ${context.userId} and following_id = ${data.userId}`;
    }
    return { ok: true as const };
  });

export const setFriend = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId: string; action: string }) => {
    const action = ["request", "accept", "decline", "remove"].includes(input?.action) ? input.action : "request";
    return { userId: text(input?.userId, 80), action };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    if (data.userId === context.userId) fail("That's you.");
    const me = context.userId;
    const other = data.userId;
    const rows = await sql.query<{ id: string; requester_id: string; addressee_id: string; status: string }>(
      `select id, requester_id, addressee_id, status from friendships
       where (requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1)
       limit 1`,
      [me, other],
    );
    const row = rows[0];
    if (data.action === "remove" || data.action === "decline") {
      if (row) await sql`delete from friendships where id = ${row.id}`;
      return { ok: true as const };
    }
    if (data.action === "accept") {
      if (!row || row.addressee_id !== me || row.status !== "pending") fail("No request to accept.");
      await sql`update friendships set status = 'accepted' where id = ${row.id}`;
      await notify(sql, row.requester_id, me, "friend", other, "accepted your friend request");
      return { ok: true as const };
    }
    if (row?.status === "accepted") return { ok: true as const };
    if (row?.status === "pending" && row.addressee_id === me) {
      await sql`update friendships set status = 'accepted' where id = ${row.id}`;
      await notify(sql, row.requester_id, me, "friend", other, "accepted your friend request");
      return { ok: true as const };
    }
    if (!row) {
      await sql`
        insert into friendships (id, requester_id, addressee_id, status)
        values (${id()}, ${me}, ${other}, 'pending')
      `;
      await notify(sql, other, me, "friend_request", me, "sent a friend request");
    }
    return { ok: true as const };
  });

export const setBlock = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId: string; on: boolean }) => ({
    userId: text(input?.userId, 80),
    on: Boolean(input?.on),
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    if (data.userId === context.userId) fail("You can't block yourself.");
    const target = await sql<{ user_id: string }>`select user_id from profiles where user_id = ${data.userId}`;
    if (!target.length) fail("That person isn't here.");
    if (!data.on) {
      await sql`delete from blocks where blocker_id = ${context.userId} and blocked_id = ${data.userId}`;
      return { ok: true as const };
    }
    await sql`
      insert into blocks (blocker_id, blocked_id) values (${context.userId}, ${data.userId})
      on conflict do nothing
    `;
    await sql`
      delete from follows
      where (follower_id = ${context.userId} and following_id = ${data.userId})
         or (follower_id = ${data.userId} and following_id = ${context.userId})
    `;
    await sql`
      delete from friendships
      where (requester_id = ${context.userId} and addressee_id = ${data.userId})
         or (requester_id = ${data.userId} and addressee_id = ${context.userId})
    `;
    return { ok: true as const };
  });

export const listBlocked = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await ready(context.userId);
    const rows = await sql<{ username: string }>`
      select pr.username from blocks b
      join profiles pr on pr.user_id = b.blocked_id
      where b.blocker_id = ${context.userId}
      order by b.created_at desc
      limit 80
    `;
    const people = await Promise.all(
      rows.map((row) => loadProfile(sql, context.userId, "pr.username = $2", [row.username])),
    );
    return people.filter((person): person is Profile => Boolean(person));
  });

export const listRelations = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { username: string; kind: string }) => ({
    username: text(input?.username, 20).toLowerCase(),
    kind: input?.kind === "following" || input?.kind === "friends" ? input.kind : "followers",
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const profile = await loadProfile(sql, context.userId, "lower(pr.username) = $2", [data.username]);
    if (!profile) fail("No one by that name.");
    if (profile.isPrivate && !profile.isMe && !profile.isFollowing) return [] as Profile[];
    let usernames: { username: string }[] = [];
    if (data.kind === "followers") {
      usernames = await sql.query(
        `select pr.username from follows f join profiles pr on pr.user_id = f.follower_id
         where f.following_id = $1 order by f.created_at desc limit 60`,
        [profile.userId],
      );
    } else if (data.kind === "following") {
      usernames = await sql.query(
        `select pr.username from follows f join profiles pr on pr.user_id = f.following_id
         where f.follower_id = $1 order by f.created_at desc limit 60`,
        [profile.userId],
      );
    } else {
      usernames = await sql.query(
        `select pr.username from friendships fr
         join profiles pr on pr.user_id = case when fr.requester_id = $1 then fr.addressee_id else fr.requester_id end
         where fr.status = 'accepted' and (fr.requester_id = $1 or fr.addressee_id = $1)
         limit 60`,
        [profile.userId],
      );
    }
    const people = await Promise.all(
      usernames.map((row) => loadProfile(sql, context.userId, "pr.username = $2", [row.username])),
    );
    return people.filter((person): person is Profile => Boolean(person));
  });

export const listSuggestions = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await ready(context.userId);
    const rows = await sql.query<{ username: string }>(
      `select username from profiles
       where user_id <> $1
         and not exists (select 1 from follows f where f.follower_id = $1 and f.following_id = profiles.user_id)
       order by created_at desc limit 5`,
      [context.userId],
    );
    const people = await Promise.all(rows.map((row) => loadProfile(sql, context.userId, "pr.username = $2", [row.username])));
    return people.filter((person): person is Profile => Boolean(person));
  });

async function listGroupRows(
  sql: Sql,
  me: string,
  pattern: string | null,
  limit: number,
  before: { at: string; id: string } | null = null,
): Promise<GroupCard[]> {
  const params: unknown[] = [me];
  let filter = `(g.privacy <> 'hidden' or exists (select 1 from group_members gm where gm.group_id = g.id and gm.user_id = $1))`;
  if (pattern) {
    params.push(pattern);
    filter += ` and (g.name ilike $${params.length} escape '\\' or g.description ilike $${params.length} escape '\\')`;
  }
  if (before) {
    params.push(before.at, before.id);
    filter += ` and (g.created_at, g.id) < ($${params.length - 1}::timestamptz, $${params.length})`;
  }
  params.push(limit);
  const rows = await sql.query<{
    id: string;
    slug: string;
    name: string;
    description: string;
    cover_url: string;
    privacy: string;
    rules: string;
    owner_id: string;
    created_at: string;
    member_count: number;
    my_status: string | null;
    my_role: string | null;
  }>(
    `select g.id, g.slug, g.name, g.description, coalesce(g.cover_url,'') as cover_url,
            g.privacy, g.rules, g.owner_id, g.created_at::text as created_at,
            (select count(*)::int from group_members gm where gm.group_id = g.id and gm.status = 'active') as member_count,
            (select status from group_members gm where gm.group_id = g.id and gm.user_id = $1) as my_status,
            (select role from group_members gm where gm.group_id = g.id and gm.user_id = $1) as my_role
     from groups g
     where ${filter}
     order by g.created_at desc, g.id desc
     limit $${params.length}`,
    params,
  );
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    coverUrl: emptyToNull(row.cover_url),
    privacy: row.privacy === "private" || row.privacy === "hidden" ? row.privacy : "public",
    rules: row.rules,
    ownerId: row.owner_id,
    memberCount: num(row.member_count),
    myStatus: row.my_status === "pending" || row.my_status === "active" ? row.my_status : "none",
    myRole: row.my_role,
    createdAt: str(row.created_at),
  }));
}

export const listGroups = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await ready(context.userId);
    return listGroupRows(sql, context.userId, null, 40);
  });

export const getGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { slug: string }) => ({ slug: text(input?.slug, 40).toLowerCase() }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const groups = await listGroupRows(sql, context.userId, null, 200);
    const group = groups.find((item) => item.slug === data.slug);
    if (!group) fail("That grove doesn't exist.");
    if (group.privacy === "hidden" && group.myStatus !== "active") fail("This grove is hidden.");
    const posts = group.myStatus === "active" || group.privacy === "public"
      ? await postsWhere(sql, context.userId, (ph) => `p.group_id = ${ph(group.id)}`, 20)
      : { items: [], nextCursor: null };
    return { group, posts: posts.items };
  });

export const createGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { name: string; description: string; privacy: string; rules: string; coverUrl: string }) => {
    const name = text(input?.name, 60);
    if (name.length < 2) fail("Name the grove.");
    const privacy = input?.privacy === "private" || input?.privacy === "hidden" ? input.privacy : "public";
    return {
      name,
      description: text(input?.description, 400),
      privacy,
      rules: text(input?.rules, 400),
      coverUrl: cleanMedia(text(input?.coverUrl, 1_700_000), input?.coverUrl ? "image" : "none"),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    let slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
    if (slug.length < 3) slug = `grove-${slug}`.slice(0, 24);
    const groupId = id();
    for (let i = 0; i < 5; i += 1) {
      const next = i === 0 ? slug : `${slug}-${i + 1}`;
      try {
        await sql`
          insert into groups (id, owner_id, slug, name, description, cover_url, privacy, rules)
          values (${groupId}, ${context.userId}, ${next}, ${data.name}, ${data.description}, ${data.coverUrl}, ${data.privacy}, ${data.rules})
        `;
        await sql`
          insert into group_members (group_id, user_id, role, status)
          values (${groupId}, ${context.userId}, 'owner', 'active')
        `;
        return { slug: next };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!/unique|duplicate/i.test(message)) throw error;
      }
    }
    fail("Could not create that grove. Try another name.");
  });

export const joinGroup = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; action: string }) => ({
    id: text(input?.id, 80),
    action: input?.action === "leave" ? "leave" : "join",
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const groups = await sql<{ owner_id: string; privacy: string }>`
      select owner_id, privacy from groups where id = ${data.id}
    `;
    const group = groups[0];
    if (!group) fail("That grove doesn't exist.");
    if (data.action === "leave") {
      if (group.owner_id === context.userId) fail("Owners stay until the grove is closed.");
      await sql`delete from group_members where group_id = ${data.id} and user_id = ${context.userId}`;
      return { ok: true as const };
    }
    const status = group.privacy === "public" ? "active" : "pending";
    await sql`
      insert into group_members (group_id, user_id, role, status)
      values (${data.id}, ${context.userId}, 'member', ${status})
      on conflict (group_id, user_id) do update set status = excluded.status
    `;
    if (status === "pending") {
      await notify(sql, group.owner_id, context.userId, "group", data.id, "asked to join your grove");
    }
    return { ok: true as const };
  });

export const listSaved = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await ready(context.userId);
    return postsWhere(
      sql,
      context.userId,
      () => `exists (select 1 from post_saves sv where sv.post_id = p.id and sv.user_id = $1)`,
      30,
    );
  });

export const listProfilePosts = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { username: string }) => ({ username: text(input?.username, 20).toLowerCase() }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const profile = await loadProfile(sql, context.userId, "lower(pr.username) = $2", [data.username]);
    if (!profile) fail("No one by that name.");
    if (profile.isPrivate && !profile.isMe && !profile.isFollowing) {
      return { locked: true as const, posts: [] as Post[], reels: [] as Reel[] };
    }
    if (!profile.isMe && (profile.blockedByMe || profile.blockedMe)) {
      return { locked: true as const, posts: [] as Post[], reels: [] as Reel[] };
    }
    const posts = await postsWhere(sql, context.userId, (ph) => `p.author_id = ${ph(profile.userId)} and p.group_id is null`, 30);
    const reels = await loadReels(sql, context.userId, (ph) => `r.author_id = ${ph(profile.userId)}`, 20);
    return { locked: false as const, posts: posts.items, reels: reels.items };
  });

type ReelRow = {
  id: string;
  author_id: string;
  video_url: string;
  poster_url: string;
  caption: string;
  created_at: string;
  username: string;
  display_name: string;
  avatar_url: string;
  like_count: number;
  comment_count: number;
  view_count: number;
  liked: boolean;
  following_author: boolean;
};

async function loadReels(
  sql: Sql,
  me: string,
  build: (ph: (value: unknown) => string) => string,
  limit = 8,
): Promise<Page<Reel>> {
  const values: unknown[] = [me];
  const ph = (value: unknown) => {
    values.push(value);
    return `$${values.length}`;
  };
  const extra = build(ph);
  values.push(limit);
  const rows = await sql.query<ReelRow>(
    `select r.id, r.author_id, r.video_url, coalesce(r.poster_url,'') as poster_url, r.caption,
            r.created_at::text as created_at, pr.username, pr.display_name,
            coalesce(pr.avatar_url,'') as avatar_url,
            (select count(*)::int from reel_likes l where l.reel_id = r.id) as like_count,
            (select count(*)::int from reel_comments c where c.reel_id = r.id) as comment_count,
            (select count(*)::int from reel_views v where v.reel_id = r.id) as view_count,
            exists(select 1 from reel_likes l where l.reel_id = r.id and l.user_id = $1) as liked,
            exists(select 1 from follows f where f.follower_id = $1 and f.following_id = r.author_id) as following_author
     from reels r join profiles pr on pr.user_id = r.author_id
     where (
       r.author_id = $1
       or pr.is_private = false
       or exists (select 1 from follows f where f.follower_id = $1 and f.following_id = r.author_id)
     ) and (${extra})
     and not exists (
       select 1 from blocks b
       where (b.blocker_id = $1 and b.blocked_id = r.author_id)
          or (b.blocker_id = r.author_id and b.blocked_id = $1)
     )
     order by r.created_at desc, r.id desc
     limit $${values.length}`,
    values,
  );
  const items: Reel[] = rows.map((row) => ({
    id: row.id,
    authorId: row.author_id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: emptyToNull(row.avatar_url),
    videoUrl: row.video_url,
    posterUrl: emptyToNull(row.poster_url),
    caption: row.caption,
    createdAt: str(row.created_at),
    likeCount: num(row.like_count),
    commentCount: num(row.comment_count),
    viewCount: num(row.view_count),
    liked: boolish(row.liked),
    followingAuthor: boolish(row.following_author),
  }));
  return { items, nextCursor: cursorOf(items, limit) };
}

export const listReels = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { cursor: string | null }) => ({ cursor: text(input?.cursor, 80) || null }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const cursor = parseCursor(data.cursor);
    return loadReels(sql, context.userId, (ph) => {
      if (!cursor) return "true";
      return `(r.created_at, r.id) < (${ph(cursor.at)}::timestamptz, ${ph(cursor.id)})`;
    });
  });

export const createReel = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { videoUrl: string; posterUrl: string; caption: string }) => {
    const videoUrl = cleanMedia(text(input?.videoUrl, 1_700_000), "video");
    if (!videoUrl) fail("Add a video or a direct link.");
    return {
      videoUrl,
      posterUrl: cleanMedia(text(input?.posterUrl, 1_700_000), input?.posterUrl ? "image" : "none"),
      caption: text(input?.caption, 500),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const reelId = id();
    await sql`
      insert into reels (id, author_id, video_url, poster_url, caption)
      values (${reelId}, ${context.userId}, ${data.videoUrl}, ${data.posterUrl}, ${data.caption})
    `;
    return { id: reelId };
  });

export const toggleReelLike = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const page = await loadReels(sql, context.userId, (ph) => `r.id = ${ph(data.id)}`, 1);
    const reel = page.items[0];
    if (!reel) fail("That reel isn't available.");
    if (reel.liked) {
      await sql`delete from reel_likes where user_id = ${context.userId} and reel_id = ${data.id}`;
      return { liked: false };
    }
    await sql`insert into reel_likes (user_id, reel_id) values (${context.userId}, ${data.id}) on conflict do nothing`;
    await notify(sql, reel.authorId, context.userId, "reel_like", reel.id, "liked your reel");
    return { liked: true };
  });

export const seeReel = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    await sql`
      insert into reel_views (user_id, reel_id) values (${context.userId}, ${data.id})
      on conflict do nothing
    `;
    return { ok: true as const };
  });

export const listReelComments = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }): Promise<Comment[]> => {
    const sql = await ready(context.userId);
    const rows = await sql.query<{
      id: string;
      author_id: string;
      body: string;
      created_at: string;
      username: string;
      display_name: string;
      avatar_url: string;
    }>(
      `select c.id, c.author_id, c.body, c.created_at::text as created_at,
              pr.username, pr.display_name, coalesce(pr.avatar_url,'') as avatar_url
       from reel_comments c join profiles pr on pr.user_id = c.author_id
       where c.reel_id = $1 order by c.created_at asc limit 80`,
      [data.id],
    );
    return rows.map((row) => ({
      id: row.id,
      postId: data.id,
      authorId: row.author_id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: emptyToNull(row.avatar_url),
      body: row.body,
      createdAt: str(row.created_at),
      isMine: row.author_id === context.userId,
      liked: false,
      likeCount: 0,
    }));
  });

export const addReelComment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; body: string }) => {
    const body = text(input?.body, 500);
    if (!body) fail("Write a comment first.");
    return { id: text(input?.id, 80), body };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const page = await loadReels(sql, context.userId, (ph) => `r.id = ${ph(data.id)}`, 1);
    if (!page.items[0]) fail("That reel isn't available.");
    await sql`
      insert into reel_comments (id, reel_id, author_id, body)
      values (${id()}, ${data.id}, ${context.userId}, ${data.body})
    `;
    await notify(sql, page.items[0].authorId, context.userId, "reel_comment", data.id, data.body);
    return { ok: true as const };
  });

export const deleteReel = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql`delete from reels where id = ${data.id} and author_id = ${context.userId} returning id`;
    if (!rows.length) fail("You can only remove your own reels.");
    return { ok: true as const };
  });

export const listThreads = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Thread[]> => {
    const sql = await ready(context.userId);
    await sql`update conversation_members set last_seen_at = now() where user_id = ${context.userId}`;
    const rows = await sql.query<{
      id: string;
      title: string;
      is_group: boolean;
      last_body: string | null;
      last_at: string | null;
      unread: number;
    }>(
      `select c.id, c.title, c.is_group,
              (select case
                 when coalesce(body, '') <> '' then body
                 when attachment_kind = 'image' then 'Photo'
                 when attachment_kind = 'video' then 'Video'
                 when attachment_kind = 'audio' then 'Voice note'
                 when attachment_kind = 'file' then 'File'
                 else ''
               end
               from messages m where m.conversation_id = c.id order by created_at desc limit 1) as last_body,
              (select created_at::text from messages m where m.conversation_id = c.id order by created_at desc limit 1) as last_at,
              (select count(*)::int from messages m
                where m.conversation_id = c.id and m.sender_id <> $1
                  and m.created_at > coalesce(cm.last_read_at, 'epoch')) as unread
       from conversations c
       join conversation_members cm on cm.conversation_id = c.id and cm.user_id = $1
       order by coalesce((select created_at from messages m where m.conversation_id = c.id order by created_at desc limit 1), c.created_at) desc
       limit 40`,
      [context.userId],
    );
    const threads: Thread[] = [];
    for (const row of rows) {
      const peers = await sql.query<{
        user_id: string;
        username: string;
        display_name: string;
        avatar_url: string;
        last_seen_at: string | null;
        typing_at: string | null;
      }>(
        `select pr.user_id, pr.username, pr.display_name, coalesce(pr.avatar_url,'') as avatar_url,
                cm.last_seen_at::text as last_seen_at, cm.typing_at::text as typing_at
         from conversation_members cm join profiles pr on pr.user_id = cm.user_id
         where cm.conversation_id = $1 and cm.user_id <> $2 limit 1`,
        [row.id, context.userId],
      );
      const peer = peers[0];
      threads.push({
        id: row.id,
        title: row.title || peer?.display_name || "Conversation",
        isGroup: boolish(row.is_group),
        lastBody: row.last_body ?? "",
        lastAt: row.last_at,
        unread: num(row.unread),
        peerSeenAt: peer?.last_seen_at ?? null,
        peerTyping: isTyping(peer?.typing_at),
        peer: peer
          ? {
              userId: peer.user_id,
              username: peer.username,
              displayName: peer.display_name,
              avatarUrl: emptyToNull(peer.avatar_url),
            }
          : null,
      });
    }
    return threads;
  });

export const openThread = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { userId: string }) => ({ userId: text(input?.userId, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    if (data.userId === context.userId) fail("Pick someone else.");
    const target = await sql<{ user_id: string }>`select user_id from profiles where user_id = ${data.userId}`;
    if (!target.length) fail("That person isn't here.");
    const blocked = await sql<{ blocker_id: string }>`
      select blocker_id from blocks
      where (blocker_id = ${context.userId} and blocked_id = ${data.userId})
         or (blocker_id = ${data.userId} and blocked_id = ${context.userId})
      limit 1
    `;
    if (blocked.length) fail("You can't message this person.");
    const existing = await sql.query<{ id: string }>(
      `select c.id from conversations c
       join conversation_members a on a.conversation_id = c.id and a.user_id = $1
       join conversation_members b on b.conversation_id = c.id and b.user_id = $2
       where c.is_group = false
       limit 1`,
      [context.userId, data.userId],
    );
    if (existing[0]) return { id: existing[0].id };
    const conversationId = id();
    await sql`insert into conversations (id, is_group) values (${conversationId}, false)`;
    await sql`insert into conversation_members (conversation_id, user_id) values (${conversationId}, ${context.userId})`;
    await sql`insert into conversation_members (conversation_id, user_id) values (${conversationId}, ${data.userId})`;
    return { id: conversationId };
  });

export const listMessages = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; before?: string }) => ({
    id: text(input?.id, 80),
    before: text(input?.before, 80),
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    await memberOf(sql, data.id, context.userId);
    await sql`update conversation_members set last_seen_at = now() where conversation_id = ${data.id} and user_id = ${context.userId}`;
    const prior = await sql<{ last_read_at: string | null }>`
      select last_read_at::text as last_read_at from conversation_members
      where conversation_id = ${data.id} and user_id = ${context.userId}
    `;
    await sql`
      update messages set delivered_at = now()
      where conversation_id = ${data.id} and sender_id <> ${context.userId} and delivered_at is null
    `;
    if (!data.before) {
      await sql`
        update conversation_members set last_read_at = now()
        where conversation_id = ${data.id} and user_id = ${context.userId}
      `;
    }
    const rows = await sql.query<{
      id: string;
      sender_id: string;
      body: string;
      created_at: string;
      reply_to: string | null;
      reply_body: string | null;
      attachment_url: string;
      attachment_kind: string;
      attachment_name: string;
      delivered_at: string | null;
      display_name: string;
      username: string;
      avatar_url: string;
    }>(
      `select m.id, m.sender_id, m.body, m.created_at::text as created_at, m.reply_to, r.body as reply_body,
              coalesce(m.attachment_url, '') as attachment_url, coalesce(m.attachment_kind, '') as attachment_kind,
              coalesce(m.attachment_name, '') as attachment_name, m.delivered_at::text as delivered_at,
              pr.display_name, pr.username, coalesce(pr.avatar_url,'') as avatar_url
       from (
         select * from messages
         where conversation_id = $1
           and ($2::text is null or created_at < $2::timestamptz)
         order by created_at desc
         limit 40
       ) m
       join profiles pr on pr.user_id = m.sender_id
       left join messages r on r.id = m.reply_to
       order by m.created_at asc`,
      [data.id, data.before || null],
    );
    const ids = rows.map((row) => row.id);
    const reactionRows = ids.length
      ? await sql.query<{ message_id: string; emoji: string; user_id: string }>(
          `select message_id, emoji, user_id from message_reactions where message_id = any($1::text[])`,
          [ids],
        )
      : [];
    const peer = await sql.query<{
      user_id: string;
      username: string;
      display_name: string;
      avatar_url: string;
      last_seen_at: string | null;
      typing_at: string | null;
      last_read_at: string | null;
    }>(
      `select pr.user_id, pr.username, pr.display_name, coalesce(pr.avatar_url,'') as avatar_url,
              cm.last_seen_at::text as last_seen_at, cm.typing_at::text as typing_at, cm.last_read_at::text as last_read_at
       from conversation_members cm join profiles pr on pr.user_id = cm.user_id
       where cm.conversation_id = $1 and cm.user_id <> $2 limit 1`,
      [data.id, context.userId],
    );
    const peerRow = peer[0];
    const lastRead = prior[0]?.last_read_at ?? null;
    const firstUnread = data.before
      ? null
      : rows.find((row) => row.sender_id !== context.userId && (!lastRead || Date.parse(row.created_at) > Date.parse(lastRead)))?.id ?? null;
    return {
      messages: rows.map((row) => ({
        id: row.id,
        conversationId: data.id,
        senderId: row.sender_id,
        body: row.body,
        createdAt: str(row.created_at),
        mine: row.sender_id === context.userId,
        senderName: row.display_name,
        senderUsername: row.username,
        senderAvatar: emptyToNull(row.avatar_url),
        replyTo: row.reply_to,
        replyBody: row.reply_body,
        attachmentUrl: emptyToNull(row.attachment_url),
        attachmentKind: row.attachment_kind || "",
        attachmentName: row.attachment_name || "",
        deliveredAt: row.delivered_at,
        reactions: groupReactions(reactionRows.filter((item) => item.message_id === row.id), context.userId),
      })),
      hasOlder: rows.length === 40,
      firstUnreadId: firstUnread,
      peerSeenAt: peerRow?.last_seen_at ?? null,
      peerTyping: isTyping(peerRow?.typing_at),
      peerReadAt: peerRow?.last_read_at ?? null,
      peer: peerRow
        ? {
            userId: peerRow.user_id,
            username: peerRow.username,
            displayName: peerRow.display_name,
            avatarUrl: emptyToNull(peerRow.avatar_url),
          }
        : null,
    };
  });

function groupReactions(rows: { emoji: string; user_id: string }[], userId: string) {
  const map = new Map<string, { emoji: string; count: number; mine: boolean }>();
  for (const row of rows) {
    const current = map.get(row.emoji) ?? { emoji: row.emoji, count: 0, mine: false };
    current.count += 1;
    if (row.user_id === userId) current.mine = true;
    map.set(row.emoji, current);
  }
  return [...map.values()];
}

function attachmentOf(input: { url?: string; kind?: string; name?: string }) {
  const kind = text(input?.kind, 20);
  const url = typeof input?.url === "string" ? input.url : "";
  const name = text(input?.name, 120);
  if (!url) return { url: "", kind: "", name: "" };
  if (!["image", "video", "audio", "file"].includes(kind)) fail("That attachment isn't supported.");
  if (!url.startsWith("data:")) fail("Attach a file from this device.");
  if (url.length > 1_600_000) fail("That file is too heavy. Try a smaller one.");
  if (kind === "image" && !url.startsWith("data:image/")) fail("Use an image file.");
  if (kind === "video" && !url.startsWith("data:video/")) fail("Use a video file.");
  if (kind === "audio" && !url.startsWith("data:audio/")) fail("Use an audio recording.");
  return { url, kind, name };
}

export const sendMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; body?: string; replyTo?: string; attachmentUrl?: string; attachmentKind?: string; attachmentName?: string; clientId?: string }) => {
    const body = text(input?.body, 2000);
    const attachment = attachmentOf({
      url: input?.attachmentUrl,
      kind: input?.attachmentKind,
      name: input?.attachmentName,
    });
    if (!body && !attachment.url) fail("Write a message first.");
    return {
      id: text(input?.id, 80),
      body,
      replyTo: text(input?.replyTo, 80),
      attachment,
      clientId: text(input?.clientId, 80),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    await memberOf(sql, data.id, context.userId);
    if (data.replyTo) {
      const reply = await sql<{ id: string }>`select id from messages where id = ${data.replyTo} and conversation_id = ${data.id}`;
      if (!reply.length) fail("That reply isn't in this conversation.");
    }
    const messageId = id();
    await sql`
      insert into messages (id, conversation_id, sender_id, body, reply_to, attachment_url, attachment_kind, attachment_name)
      values (
        ${messageId}, ${data.id}, ${context.userId}, ${data.body}, ${data.replyTo || null},
        ${data.attachment.url}, ${data.attachment.kind}, ${data.attachment.name}
      )
    `;
    await sql`
      update conversation_members set typing_at = null
      where conversation_id = ${data.id} and user_id = ${context.userId}
    `;
    const preview = data.body || (data.attachment.kind === "audio" ? "Voice note" : "Sent an attachment");
    const others = await sql<{ user_id: string }>`
      select user_id from conversation_members where conversation_id = ${data.id} and user_id <> ${context.userId}
    `;
    for (const other of others) {
      await notify(sql, other.user_id, context.userId, "message", data.id, preview);
    }
    return { id: messageId, clientId: data.clientId };
  });

export const deleteMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql`
      delete from messages where id = ${data.id} and sender_id = ${context.userId} returning id
    `;
    if (!rows.length) fail("You can only remove your own messages.");
    return { ok: true as const };
  });

export const reactToMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; emoji: string }) => {
    const emoji = text(input?.emoji, 8);
    if (!emoji) fail("Choose a reaction.");
    return { id: text(input?.id, 80), emoji };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql<{ conversation_id: string }>`select conversation_id from messages where id = ${data.id}`;
    const conversationId = rows[0]?.conversation_id;
    if (!conversationId) fail("That message is gone.");
    await memberOf(sql, conversationId, context.userId);
    const existing = await sql<{ emoji: string }>`
      select emoji from message_reactions where message_id = ${data.id} and user_id = ${context.userId} and emoji = ${data.emoji}
    `;
    if (existing.length) {
      await sql`delete from message_reactions where message_id = ${data.id} and user_id = ${context.userId} and emoji = ${data.emoji}`;
    } else {
      await sql`insert into message_reactions (message_id, user_id, emoji) values (${data.id}, ${context.userId}, ${data.emoji})`;
      const sender = await sql<{ sender_id: string }>`select sender_id from messages where id = ${data.id}`;
      if (sender[0]) await notify(sql, sender[0].sender_id, context.userId, "message_reaction", conversationId, `reacted ${data.emoji}`);
    }
    return { ok: true as const };
  });

export const setTyping = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; on: boolean }) => ({ id: text(input?.id, 80), on: Boolean(input?.on) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    await memberOf(sql, data.id, context.userId);
    await sql`
      update conversation_members
      set typing_at = case when ${data.on} then now() else null end
      where conversation_id = ${data.id} and user_id = ${context.userId}
    `;
    return { ok: true as const };
  });

export const pollCall = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { conversationId?: string }) => ({ conversationId: text(input?.conversationId, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    await sql`
      update calls set status = 'ended', ended_at = now()
      where status = 'ringing' and started_at is null and created_at < now() - interval '2 minutes'
    `;
    const rows = await sql.query<{
      id: string;
      conversation_id: string;
      caller_id: string;
      kind: string;
      status: string;
      offer: string;
      answer: string;
      started_at: string | null;
      display_name: string;
    }>(
      data.conversationId
        ? `select c.id, c.conversation_id, c.caller_id, c.kind, c.status, c.offer, c.answer, c.started_at::text as started_at, pr.display_name
           from calls c
           join conversation_members cm on cm.conversation_id = c.conversation_id and cm.user_id = $1
           join profiles pr on pr.user_id = c.caller_id
           where c.conversation_id = $2 and (c.status in ('ringing', 'active') or (c.status = 'ended' and c.ended_at > now() - interval '20 seconds'))
           order by c.created_at desc limit 1`
        : `select c.id, c.conversation_id, c.caller_id, c.kind, c.status, c.offer, c.answer, c.started_at::text as started_at, pr.display_name
           from calls c
           join conversation_members cm on cm.conversation_id = c.conversation_id and cm.user_id = $1
           join profiles pr on pr.user_id = c.caller_id
           where c.caller_id <> $1 and c.status = 'ringing'
           order by c.created_at desc limit 1`,
      data.conversationId ? [context.userId, data.conversationId] : [context.userId],
    );
    const call = rows[0];
    if (!call) return { call: null as null };
    if (data.conversationId) await memberOf(sql, data.conversationId, context.userId);
    const candidates = await sql.query<{ id: string; sender_id: string; candidate: string }>(
      `select id, sender_id, candidate from call_candidates where call_id = $1 order by created_at asc`,
      [call.id],
    );
    return {
      call: {
        id: call.id,
        conversationId: call.conversation_id,
        callerId: call.caller_id,
        callerName: call.display_name,
        kind: call.kind,
        status: call.status,
        offer: call.offer,
        answer: call.answer,
        startedAt: call.started_at,
        mine: call.caller_id === context.userId,
        candidates: candidates.map((item) => ({ id: item.id, senderId: item.sender_id, candidate: item.candidate })),
      },
    };
  });

export const startCall = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { conversationId: string; kind: string; offer: string }) => {
    const kind = input?.kind === "video" ? "video" : "audio";
    const offer = payload(input?.offer, 100000);
    if (!offer.trim()) fail("The call could not be started.");
    return { conversationId: text(input?.conversationId, 80), kind, offer };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    await memberOf(sql, data.conversationId, context.userId);
    const open = await sql<{ id: string }>`
      select id from calls where conversation_id = ${data.conversationId} and status in ('ringing', 'active') limit 1
    `;
    if (open.length) fail("A call is already open in this conversation.");
    const callId = id();
    await sql`
      insert into calls (id, conversation_id, caller_id, kind, status, offer)
      values (${callId}, ${data.conversationId}, ${context.userId}, ${data.kind}, 'ringing', ${data.offer})
    `;
    return { id: callId };
  });

export const answerCall = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; answer: string }) => {
    const answer = payload(input?.answer, 100000);
    if (!answer.trim()) fail("The answer was empty.");
    return { id: text(input?.id, 80), answer };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql<{ conversation_id: string; caller_id: string; status: string }>`
      select conversation_id, caller_id, status from calls where id = ${data.id}
    `;
    const call = rows[0];
    if (!call || call.status !== "ringing") fail("That call is no longer ringing.");
    await memberOf(sql, call.conversation_id, context.userId);
    if (call.caller_id === context.userId) fail("Wait for the other person to answer.");
    await sql`
      update calls set answer = ${data.answer}, status = 'active', started_at = now()
      where id = ${data.id}
    `;
    return { ok: true as const };
  });

export const signalCall = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; candidate: string }) => ({
    id: text(input?.id, 80),
    candidate: payload(input?.candidate, 12000),
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    if (!data.candidate) return { ok: true as const };
    const rows = await sql<{ conversation_id: string }>`select conversation_id from calls where id = ${data.id}`;
    if (!rows[0]) fail("That call is gone.");
    await memberOf(sql, rows[0].conversation_id, context.userId);
    await sql`
      insert into call_candidates (id, call_id, sender_id, candidate)
      values (${id()}, ${data.id}, ${context.userId}, ${data.candidate})
    `;
    return { ok: true as const };
  });

export const endCall = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql<{ conversation_id: string }>`select conversation_id from calls where id = ${data.id}`;
    if (!rows[0]) return { ok: true as const };
    await memberOf(sql, rows[0].conversation_id, context.userId);
    await sql`update calls set status = 'ended', ended_at = now() where id = ${data.id} and status <> 'ended'`;
    return { ok: true as const };
  });


export const listNotices = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Notice[]> => {
    const sql = await ready(context.userId);
    const rows = await sql.query<{
      id: string;
      kind: string;
      preview: string;
      entity_id: string;
      read_at: string | null;
      created_at: string;
      actor_id: string;
      username: string;
      display_name: string;
      avatar_url: string;
    }>(
      `select n.id, n.kind, n.preview, n.entity_id, n.read_at::text as read_at, n.created_at::text as created_at,
              n.actor_id, pr.username, pr.display_name, coalesce(pr.avatar_url,'') as avatar_url
       from notifications n join profiles pr on pr.user_id = n.actor_id
       where n.recipient_id = $1
       order by n.created_at desc limit 40`,
      [context.userId],
    );
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      preview: row.preview,
      entityId: row.entity_id,
      read: Boolean(row.read_at),
      createdAt: str(row.created_at),
      actorId: row.actor_id,
      actorUsername: row.username,
      actorName: row.display_name,
      actorAvatar: emptyToNull(row.avatar_url),
    }));
  });

export const markNoticesRead = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await ready(context.userId);
    await sql`update notifications set read_at = now() where recipient_id = ${context.userId} and read_at is null`;
    return { ok: true as const };
  });

export const getPushConfig = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async () => ({
    publicKey: process.env.VAPID_PUBLIC_KEY || "",
    enabled: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
  }));

export const savePushSubscription = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }) => {
    const endpoint = text(input?.endpoint, 2000);
    const p256dh = text(input?.keys?.p256dh, 400);
    const auth = text(input?.keys?.auth, 400);
    if (!endpoint || !p256dh || !auth) fail("That push subscription is incomplete.");
    return { endpoint, p256dh, auth };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    await sql`
      insert into push_subscriptions (id, user_id, endpoint, p256dh, auth)
      values (${id()}, ${context.userId}, ${data.endpoint}, ${data.p256dh}, ${data.auth})
      on conflict (endpoint) do update set user_id = ${context.userId}, p256dh = ${data.p256dh}, auth = ${data.auth}
    `;
    return { ok: true as const };
  });

export const getNoticePrefs = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await ready(context.userId);
    const rows = await sql<{
      push_enabled: boolean;
      likes: boolean;
      comments: boolean;
      follows: boolean;
      messages: boolean;
      mentions: boolean;
      stories: boolean;
    }>`
      select push_enabled, likes, comments, follows, messages, mentions, stories
      from notification_prefs where user_id = ${context.userId}
    `;
    const row = rows[0];
    return {
      push: row ? row.push_enabled !== false : true,
      likes: row ? row.likes !== false : true,
      comments: row ? row.comments !== false : true,
      follows: row ? row.follows !== false : true,
      messages: row ? row.messages !== false : true,
      mentions: row ? row.mentions !== false : true,
      stories: row ? row.stories !== false : true,
    };
  });

export const setNoticePrefs = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: {
    push?: boolean;
    likes?: boolean;
    comments?: boolean;
    follows?: boolean;
    messages?: boolean;
    mentions?: boolean;
    stories?: boolean;
  }) => ({
    push: input?.push !== false,
    likes: input?.likes !== false,
    comments: input?.comments !== false,
    follows: input?.follows !== false,
    messages: input?.messages !== false,
    mentions: input?.mentions !== false,
    stories: input?.stories !== false,
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    await sql`
      insert into notification_prefs (user_id, push_enabled, likes, comments, follows, messages, mentions, stories)
      values (${context.userId}, ${data.push}, ${data.likes}, ${data.comments}, ${data.follows}, ${data.messages}, ${data.mentions}, ${data.stories})
      on conflict (user_id) do update set
        push_enabled = ${data.push},
        likes = ${data.likes},
        comments = ${data.comments},
        follows = ${data.follows},
        messages = ${data.messages},
        mentions = ${data.mentions},
        stories = ${data.stories}
    `;
    return data;
  });

export const seeStory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id?: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql<{ author_id: string }>`
      select author_id from stories where id = ${data.id} and expires_at > now()
    `;
    const author = rows[0]?.author_id;
    if (!author || author === context.userId) return { ok: true as const };
    const seen = await sql<{ story_id: string }>`
      insert into story_views (story_id, viewer_id) values (${data.id}, ${context.userId})
      on conflict do nothing
      returning story_id
    `;
    if (seen.length) await notify(sql, author, context.userId, "story", data.id, "viewed your story");
    return { ok: true as const };
  });

export const listEvents = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<GroveEvent[]> => {
    const sql = await ready(context.userId);
    const rows = await sql.query<{
      id: string;
      host_id: string;
      title: string;
      details: string;
      place: string;
      starts_at: string;
      cover_url: string;
      display_name: string;
      username: string;
      going: number;
      interested: number;
      mine: string | null;
    }>(
      `select e.id, e.host_id, e.title, e.details, e.place, e.starts_at::text as starts_at,
              coalesce(e.cover_url,'') as cover_url, pr.display_name, pr.username,
              (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'going') as going,
              (select count(*)::int from event_rsvps r where r.event_id = e.id and r.status = 'interested') as interested,
              (select status from event_rsvps r where r.event_id = e.id and r.user_id = $1) as mine
       from events e join profiles pr on pr.user_id = e.host_id
       order by e.starts_at asc limit 40`,
      [context.userId],
    );
    return rows.map((row) => ({
      id: row.id,
      hostId: row.host_id,
      hostName: row.display_name,
      hostUsername: row.username,
      title: row.title,
      details: row.details,
      place: row.place,
      startsAt: str(row.starts_at),
      coverUrl: emptyToNull(row.cover_url),
      going: num(row.going),
      interested: num(row.interested),
      mine: row.mine === "going" || row.mine === "interested" ? row.mine : "none",
      isHost: row.host_id === context.userId,
    }));
  });

export const createEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; details: string; place: string; startsAt: string; coverUrl: string }) => {
    const title = text(input?.title, 80);
    if (title.length < 2) fail("Name the gathering.");
    const starts = new Date(text(input?.startsAt, 40));
    if (Number.isNaN(starts.getTime())) fail("Pick a date and time.");
    return {
      title,
      details: text(input?.details, 500),
      place: text(input?.place, 120),
      startsAt: starts.toISOString(),
      coverUrl: cleanMedia(text(input?.coverUrl, 1_700_000), input?.coverUrl ? "image" : "none"),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const eventId = id();
    await sql`
      insert into events (id, host_id, title, details, place, starts_at, cover_url)
      values (${eventId}, ${context.userId}, ${data.title}, ${data.details}, ${data.place}, ${data.startsAt}, ${data.coverUrl})
    `;
    await sql`
      insert into event_rsvps (event_id, user_id, status) values (${eventId}, ${context.userId}, 'going')
    `;
    return { id: eventId };
  });

export const rsvpEvent = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; status: string }) => ({
    id: text(input?.id, 80),
    status: input?.status === "going" || input?.status === "interested" ? input.status : "none",
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const events = await sql<{ host_id: string }>`select host_id from events where id = ${data.id}`;
    if (!events[0]) fail("That gathering is gone.");
    await sql`delete from event_rsvps where event_id = ${data.id} and user_id = ${context.userId}`;
    if (data.status !== "none") {
      await sql`
        insert into event_rsvps (event_id, user_id, status) values (${data.id}, ${context.userId}, ${data.status})
      `;
      await notify(sql, events[0].host_id, context.userId, "event", data.id, `is ${data.status}`);
    }
    return { ok: true as const };
  });

export const listListings = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<Listing[]> => {
    const sql = await ready(context.userId);
    const rows = await sql.query<{
      id: string;
      seller_id: string;
      title: string;
      details: string;
      price_cents: number;
      image_url: string;
      created_at: string;
      display_name: string;
      username: string;
    }>(
      `select l.id, l.seller_id, l.title, l.details, l.price_cents, coalesce(l.image_url,'') as image_url,
              l.created_at::text as created_at, pr.display_name, pr.username
       from listings l join profiles pr on pr.user_id = l.seller_id
       order by l.created_at desc limit 40`,
      [],
    );
    return rows.map((row) => ({
      id: row.id,
      sellerId: row.seller_id,
      sellerName: row.display_name,
      sellerUsername: row.username,
      title: row.title,
      details: row.details,
      priceCents: num(row.price_cents),
      imageUrl: emptyToNull(row.image_url),
      createdAt: str(row.created_at),
    }));
  });

export const createListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; details: string; price: string; imageUrl: string }) => {
    const title = text(input?.title, 80);
    if (title.length < 2) fail("Name what you're offering.");
    const price = Number(text(input?.price, 12));
    if (!Number.isFinite(price) || price < 0) fail("Enter a price.");
    return {
      title,
      details: text(input?.details, 500),
      priceCents: Math.round(price * 100),
      imageUrl: cleanMedia(text(input?.imageUrl, 1_700_000), input?.imageUrl ? "image" : "none"),
    };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const listingId = id();
    await sql`
      insert into listings (id, seller_id, title, details, price_cents, image_url)
      values (${listingId}, ${context.userId}, ${data.title}, ${data.details}, ${data.priceCents}, ${data.imageUrl})
    `;
    return { id: listingId };
  });

export const deleteListing = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql`delete from listings where id = ${data.id} and seller_id = ${context.userId} returning id`;
    if (!rows.length) fail("You can only remove your own listings.");
    return { ok: true as const };
  });

export const createLive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string }) => {
    const title = text(input?.title, 80);
    if (title.length < 2) fail("Name the room.");
    return { title };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const roomId = id();
    await sql`insert into live_rooms (id, host_id, title) values (${roomId}, ${context.userId}, ${data.title})`;
    return { id: roomId };
  });

export const getLive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }): Promise<{ room: LiveRoom; notes: LiveNote[] }> => {
    const sql = await ready(context.userId);
    const rooms = await sql.query<{
      id: string;
      host_id: string;
      title: string;
      ended_at: string | null;
      created_at: string;
      display_name: string;
      username: string;
    }>(
      `select r.id, r.host_id, r.title, r.ended_at::text as ended_at, r.created_at::text as created_at,
              pr.display_name, pr.username
       from live_rooms r join profiles pr on pr.user_id = r.host_id
       where r.id = $1`,
      [data.id],
    );
    const room = rooms[0];
    if (!room) fail("That room has closed.");
    const notes = await sql.query<{
      id: string;
      author_id: string;
      body: string;
      created_at: string;
      display_name: string;
      username: string;
    }>(
      `select m.id, m.author_id, m.body, m.created_at::text as created_at, pr.display_name, pr.username
       from live_messages m join profiles pr on pr.user_id = m.author_id
       where m.room_id = $1 order by m.created_at asc limit 100`,
      [data.id],
    );
    return {
      room: {
        id: room.id,
        hostId: room.host_id,
        hostName: room.display_name,
        hostUsername: room.username,
        title: room.title,
        ended: Boolean(room.ended_at),
        createdAt: str(room.created_at),
      },
      notes: notes.map((note) => ({
        id: note.id,
        authorId: note.author_id,
        authorName: note.display_name,
        authorUsername: note.username,
        body: note.body,
        createdAt: str(note.created_at),
        mine: note.author_id === context.userId,
      })),
    };
  });

export const sendLive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; body: string }) => {
    const body = text(input?.body, 400);
    if (!body) fail("Say something.");
    return { id: text(input?.id, 80), body };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rooms = await sql<{ host_id: string; ended_at: string | null }>`
      select host_id, ended_at::text as ended_at from live_rooms where id = ${data.id}
    `;
    if (!rooms[0]) fail("That room has closed.");
    if (rooms[0].ended_at) fail("This room has ended.");
    await sql`
      insert into live_messages (id, room_id, author_id, body)
      values (${id()}, ${data.id}, ${context.userId}, ${data.body})
    `;
    return { ok: true as const };
  });

export const endLive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string }) => ({ id: text(input?.id, 80) }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const rows = await sql`
      update live_rooms set ended_at = now() where id = ${data.id} and host_id = ${context.userId} returning id
    `;
    if (!rows.length) fail("Only the host can end this room.");
    return { ok: true as const };
  });

export const listAi = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<AiTurn[]> => {
    const sql = await ready(context.userId);
    const rows = await sql.query<{ id: string; role: string; content: string; created_at: string }>(
      `select id, role, content, created_at::text as created_at from ai_messages
       where user_id = $1 order by created_at desc limit 30`,
      [context.userId],
    );
    return rows.reverse().map((row) => ({
      id: row.id,
      role: row.role === "assistant" ? "assistant" : "user",
      content: row.content,
      createdAt: str(row.created_at),
    }));
  });

export const askAi = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { prompt: string; mode: string }) => {
    const prompt = text(input?.prompt, 2000);
    if (!prompt) fail("Ask something first.");
    const mode = ["caption", "hashtags", "ideas", "rewrite", "chat"].includes(input?.mode) ? input.mode : "chat";
    return { prompt, mode };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false as const, error: "AI is not available right now." };
    const prior = await sql.query<{ role: string; content: string }>(
      `select role, content from ai_messages where user_id = $1 order by created_at desc limit 8`,
      [context.userId],
    );
    const instruction =
      data.mode === "caption"
        ? "Write one warm, specific social caption. Under 40 words. No hashtags unless asked."
        : data.mode === "hashtags"
          ? "Suggest 8 short hashtags, one per line, no commentary."
          : data.mode === "ideas"
            ? "Offer 5 concrete post ideas as a short list."
            : data.mode === "rewrite"
              ? "Rewrite the user's text so it sounds clearer and more human. Keep their meaning."
              : "You are the quiet creative companion inside £pY Social. Be brief, specific, and kind.";
    const messages = [
      { role: "system", content: `${instruction} Never invent that an action was saved in the app.` },
      ...prior.reverse().map((row) => ({ role: row.role, content: row.content })),
      { role: "user", content: data.prompt },
    ];
    const response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: "grok-4.5", messages, max_tokens: 420, temperature: 0.7 }),
    });
    if (!response.ok) return { ok: false as const, error: "The grove's AI couldn't answer. Try again." };
    const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const answer = body.choices?.[0]?.message?.content?.trim() || "";
    if (!answer) return { ok: false as const, error: "No answer came back." };
    await sql`
      insert into ai_messages (id, user_id, role, content) values (${id()}, ${context.userId}, 'user', ${data.prompt})
    `;
    await sql`
      insert into ai_messages (id, user_id, role, content) values (${id()}, ${context.userId}, 'assistant', ${answer.slice(0, 4000)})
    `;
    return { ok: true as const, text: answer };
  });

const TIME_COLUMN = {
  feed: "feed_sec",
  reels: "reels_sec",
  messages: "messages_sec",
  explore: "explore_sec",
  communities: "communities_sec",
  other: "other_sec",
} as const;

const DEFAULT_PREFS: TimePrefs = {
  limitMin: 0,
  breakEveryMin: 0,
  breakForMin: 10,
  sleepOn: false,
  sleepStart: "22:00",
  sleepEnd: "07:00",
};

function dayStamp(value: unknown) {
  const day = text(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) fail("That day is not valid.");
  return day;
}

function clockOf(value: unknown, fallback: string) {
  const clock = text(value, 5) || fallback;
  if (clockMinutes(clock) == null) fail("Use a time like 22:00.");
  return clock.padStart(5, "0");
}

export const getTimeReport = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const sql = await ready(context.userId);
    const prefs = await sql.query<{
      limit_min: number;
      break_every_min: number;
      break_for_min: number;
      sleep_on: boolean;
      sleep_start: string;
      sleep_end: string;
    }>(
      `select limit_min, break_every_min, break_for_min, sleep_on, sleep_start, sleep_end
       from time_prefs where user_id = $1`,
      [context.userId],
    );
    const row = prefs[0];
    const days = await sql.query<{
      day: string;
      feed_sec: number;
      reels_sec: number;
      messages_sec: number;
      explore_sec: number;
      communities_sec: number;
      other_sec: number;
    }>(
      `select day::text as day, feed_sec, reels_sec, messages_sec, explore_sec, communities_sec, other_sec
       from time_days where user_id = $1 order by day desc limit 70`,
      [context.userId],
    );
    return {
      prefs: row
        ? {
            limitMin: num(row.limit_min),
            breakEveryMin: num(row.break_every_min),
            breakForMin: num(row.break_for_min) || 10,
            sleepOn: boolish(row.sleep_on),
            sleepStart: row.sleep_start,
            sleepEnd: row.sleep_end,
          }
        : DEFAULT_PREFS,
      days: days.map((item): TimeDay => ({
        day: item.day.slice(0, 10),
        feed: num(item.feed_sec),
        reels: num(item.reels_sec),
        messages: num(item.messages_sec),
        explore: num(item.explore_sec),
        communities: num(item.communities_sec),
        other: num(item.other_sec),
      })),
    };
  });

export const saveTimePrefs = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: TimePrefs) => ({
    limitMin: clampMinutes(Number(input?.limitMin), 24 * 60),
    breakEveryMin: clampMinutes(Number(input?.breakEveryMin), 240),
    breakForMin: Math.max(1, clampMinutes(Number(input?.breakForMin), 120)),
    sleepOn: Boolean(input?.sleepOn),
    sleepStart: clockOf(input?.sleepStart, "22:00"),
    sleepEnd: clockOf(input?.sleepEnd, "07:00"),
  }))
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    await sql`
      insert into time_prefs (user_id, limit_min, break_every_min, break_for_min, sleep_on, sleep_start, sleep_end)
      values (
        ${context.userId}, ${data.limitMin}, ${data.breakEveryMin}, ${data.breakForMin},
        ${data.sleepOn}, ${data.sleepStart}, ${data.sleepEnd}
      )
      on conflict (user_id) do update set
        limit_min = excluded.limit_min,
        break_every_min = excluded.break_every_min,
        break_for_min = excluded.break_for_min,
        sleep_on = excluded.sleep_on,
        sleep_start = excluded.sleep_start,
        sleep_end = excluded.sleep_end,
        updated_at = now()
    `;
    return data;
  });

export const recordTime = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { day: string; section: string; seconds: number }) => {
    const section = SECTIONS.includes(input?.section as TimeSection) ? (input.section as TimeSection) : "";
    if (!section) fail("That section is not tracked.");
    const seconds = clampMinutes(Number(input?.seconds), 30);
    if (seconds < 1) fail("Nothing to record.");
    return { day: dayStamp(input?.day), section, seconds };
  })
  .handler(async ({ context, data }) => {
    const sql = await ready(context.userId);
    const column = TIME_COLUMN[data.section];
    await sql.query(
      `insert into time_days (user_id, day, ${column})
       values ($1, $2::date, $3)
       on conflict (user_id, day) do update set ${column} = time_days.${column} + $3`,
      [context.userId, data.day, data.seconds],
    );
    return { ok: true as const };
  });


