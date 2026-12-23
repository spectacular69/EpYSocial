export type FeedTab = "foryou" | "following" | "friends" | "communities";

export type Profile = {
  userId: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  location: string;
  website: string;
  accountType: "personal" | "creator" | "business";
  isPrivate: boolean;
  createdAt: string;
  followers: number;
  following: number;
  postCount: number;
  likesReceived: number;
  isMe: boolean;
  isFollowing: boolean;
  followsMe: boolean;
  friendStatus: "none" | "pending_out" | "pending_in" | "friends";
  blockedByMe: boolean;
  blockedMe: boolean;
  badge: "none" | "blue" | "gold" | "founder";
  canManage?: boolean;
  email: string | null;
};

export type PollOption = { id: string; label: string; votes: number };

export type Post = {
  id: string;
  authorId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  body: string;
  mediaUrl: string | null;
  mediaKind: "none" | "image" | "video";
  visibility: "public" | "followers" | "friends";
  groupId: string | null;
  groupName: string | null;
  groupSlug: string | null;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  repostCount: number;
  liked: boolean;
  saved: boolean;
  followingAuthor: boolean;
  badge: "none" | "blue" | "gold" | "founder";
  poll: { options: PollOption[]; myOptionId: string | null } | null;
  repostOf: Post | null;
  repostUnavailable: boolean;
};

export type Comment = {
  id: string;
  postId: string;
  authorId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  body: string;
  createdAt: string;
  isMine: boolean;
  liked: boolean;
  likeCount: number;
};

export type Story = {
  id: string;
  authorId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  body: string;
  mediaUrl: string | null;
  bg: string;
  createdAt: string;
};

export type Reel = {
  id: string;
  authorId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  videoUrl: string;
  posterUrl: string | null;
  caption: string;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  viewCount: number;
  liked: boolean;
  followingAuthor: boolean;
};

export type Thread = {
  id: string;
  title: string;
  isGroup: boolean;
  lastBody: string;
  lastAt: string | null;
  unread: number;
  peerSeenAt?: string | null;
  peerTyping?: boolean;
  peer: {
    userId: string;
    username: string;
    displayName: string;
    avatarUrl: string | null;
  } | null;
};

export type ChatMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
  mine: boolean;
  senderName: string;
  senderUsername: string;
  senderAvatar: string | null;
  replyTo: string | null;
  replyBody: string | null;
  attachmentUrl: string | null;
  attachmentKind: string;
  attachmentName: string;
  deliveredAt: string | null;
  reactions: { emoji: string; count: number; mine: boolean }[];
};

export type Notice = {
  id: string;
  kind: string;
  preview: string;
  entityId: string;
  read: boolean;
  createdAt: string;
  actorId: string;
  actorUsername: string;
  actorName: string;
  actorAvatar: string | null;
};

export type GroupCard = {
  id: string;
  slug: string;
  name: string;
  description: string;
  coverUrl: string | null;
  privacy: "public" | "private" | "hidden";
  rules: string;
  ownerId: string;
  memberCount: number;
  myStatus: "none" | "pending" | "active";
  myRole: string | null;
  createdAt: string;
};

export type GroveEvent = {
  id: string;
  hostId: string;
  hostName: string;
  hostUsername: string;
  title: string;
  details: string;
  place: string;
  startsAt: string;
  coverUrl: string | null;
  going: number;
  interested: number;
  mine: "going" | "interested" | "none";
  isHost: boolean;
};

export type Listing = {
  id: string;
  sellerId: string;
  sellerName: string;
  sellerUsername: string;
  title: string;
  details: string;
  priceCents: number;
  imageUrl: string | null;
  createdAt: string;
};

export type LiveRoom = {
  id: string;
  hostId: string;
  hostName: string;
  hostUsername: string;
  title: string;
  ended: boolean;
  createdAt: string;
};

export type LiveNote = {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  body: string;
  createdAt: string;
  mine: boolean;
};

export type AiTurn = { id: string; role: "user" | "assistant"; content: string; createdAt: string };

export type Page<T> = { items: T[]; nextCursor: string | null };
