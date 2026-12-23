-- £pYSocial social graph. user ids are Better Auth text ids.

create table if not exists profiles (
  user_id text primary key references "user" (id) on delete cascade,
  username text not null unique,
  display_name text not null,
  bio text not null default '',
  avatar_url text,
  cover_url text,
  location text not null default '',
  website text not null default '',
  account_type text not null default 'personal',
  is_private boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists follows (
  follower_id text not null references profiles (user_id) on delete cascade,
  following_id text not null references profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id)
);

create table if not exists friendships (
  id text primary key,
  requester_id text not null references profiles (user_id) on delete cascade,
  addressee_id text not null references profiles (user_id) on delete cascade,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  unique (requester_id, addressee_id)
);

create table if not exists groups (
  id text primary key,
  owner_id text not null references profiles (user_id) on delete cascade,
  slug text not null unique,
  name text not null,
  description text not null default '',
  cover_url text,
  privacy text not null default 'public',
  rules text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists group_members (
  group_id text not null references groups (id) on delete cascade,
  user_id text not null references profiles (user_id) on delete cascade,
  role text not null default 'member',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists posts (
  id text primary key,
  author_id text not null references profiles (user_id) on delete cascade,
  body text not null default '',
  media_url text,
  media_kind text not null default 'none',
  visibility text not null default 'public',
  group_id text references groups (id) on delete cascade,
  repost_of text,
  created_at timestamptz not null default now()
);

create table if not exists comments (
  id text primary key,
  post_id text not null references posts (id) on delete cascade,
  author_id text not null references profiles (user_id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists post_likes (
  user_id text not null references profiles (user_id) on delete cascade,
  post_id text not null references posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists post_saves (
  user_id text not null references profiles (user_id) on delete cascade,
  post_id text not null references posts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists poll_options (
  id text primary key,
  post_id text not null references posts (id) on delete cascade,
  label text not null,
  position integer not null
);

create table if not exists poll_votes (
  post_id text not null references posts (id) on delete cascade,
  option_id text not null references poll_options (id) on delete cascade,
  user_id text not null references profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists stories (
  id text primary key,
  author_id text not null references profiles (user_id) on delete cascade,
  body text not null default '',
  media_url text,
  bg text not null default 'clay',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists reels (
  id text primary key,
  author_id text not null references profiles (user_id) on delete cascade,
  video_url text not null,
  poster_url text,
  caption text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists reel_likes (
  user_id text not null references profiles (user_id) on delete cascade,
  reel_id text not null references reels (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, reel_id)
);

create table if not exists reel_comments (
  id text primary key,
  reel_id text not null references reels (id) on delete cascade,
  author_id text not null references profiles (user_id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists reel_views (
  user_id text not null references profiles (user_id) on delete cascade,
  reel_id text not null references reels (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, reel_id)
);

create table if not exists conversations (
  id text primary key,
  title text not null default '',
  is_group boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists conversation_members (
  conversation_id text not null references conversations (id) on delete cascade,
  user_id text not null references profiles (user_id) on delete cascade,
  last_read_at timestamptz,
  primary key (conversation_id, user_id)
);

create table if not exists messages (
  id text primary key,
  conversation_id text not null references conversations (id) on delete cascade,
  sender_id text not null references profiles (user_id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists notifications (
  id text primary key,
  recipient_id text not null references profiles (user_id) on delete cascade,
  actor_id text not null references profiles (user_id) on delete cascade,
  kind text not null,
  entity_id text not null default '',
  preview text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists events (
  id text primary key,
  host_id text not null references profiles (user_id) on delete cascade,
  title text not null,
  details text not null default '',
  place text not null default '',
  starts_at timestamptz not null,
  cover_url text,
  created_at timestamptz not null default now()
);

create table if not exists event_rsvps (
  event_id text not null references events (id) on delete cascade,
  user_id text not null references profiles (user_id) on delete cascade,
  status text not null,
  primary key (event_id, user_id)
);

create table if not exists listings (
  id text primary key,
  seller_id text not null references profiles (user_id) on delete cascade,
  title text not null,
  details text not null default '',
  price_cents integer not null,
  image_url text,
  created_at timestamptz not null default now()
);

create table if not exists live_rooms (
  id text primary key,
  host_id text not null references profiles (user_id) on delete cascade,
  title text not null,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists live_messages (
  id text primary key,
  room_id text not null references live_rooms (id) on delete cascade,
  author_id text not null references profiles (user_id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists ai_messages (
  id text primary key,
  user_id text not null references profiles (user_id) on delete cascade,
  role text not null,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists posts_created_idx on posts (created_at);
create index if not exists comments_post_idx on comments (post_id, created_at);
create index if not exists messages_conv_idx on messages (conversation_id, created_at);
create index if not exists notifications_recipient_idx on notifications (recipient_id, created_at);
create index if not exists stories_expires_idx on stories (expires_at);
create index if not exists follows_following_idx on follows (following_id);
