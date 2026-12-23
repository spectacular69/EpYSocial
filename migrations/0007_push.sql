create table if not exists push_subscriptions (
  id text primary key,
  user_id text not null references profiles (user_id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create table if not exists notification_prefs (
  user_id text primary key references profiles (user_id) on delete cascade,
  push_enabled boolean not null default true,
  likes boolean not null default true,
  comments boolean not null default true,
  follows boolean not null default true,
  messages boolean not null default true,
  mentions boolean not null default true,
  stories boolean not null default true
);

create table if not exists story_views (
  story_id text not null references stories (id) on delete cascade,
  viewer_id text not null references profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);
