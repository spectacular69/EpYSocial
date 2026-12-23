import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  Bookmark,
  CalendarDays,
  Clapperboard,
  Compass,
  Home,
  MessageCircle,
  Plus,
  Settings,
  Sparkles,
  Store,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { Mark, Wordmark } from "@/components/brand";
import { CreateSheet } from "@/components/create-sheet";
import { UserButton } from "@/lib/auth/gates";
import { useCreate } from "@/lib/social/create-store";
import { getBadges, getMe } from "@/lib/social/server";

const NAV = [
  { to: "/", label: "Home", icon: Home },
  { to: "/explore", label: "Explore", icon: Compass },
  { to: "/reels", label: "Reels", icon: Clapperboard },
  { to: "/messages", label: "Messages", icon: MessageCircle, badge: "messages" as const },
  { to: "/groups", label: "Groves", icon: Users },
  { to: "/ai", label: "AI Space", icon: Sparkles },
  { to: "/notifications", label: "Notices", icon: Bell, badge: "notifications" as const },
  { to: "/events", label: "Gatherings", icon: CalendarDays },
  { to: "/market", label: "Market", icon: Store },
  { to: "/saved", label: "Saved", icon: Bookmark },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const openCreate = useCreate((state) => state.openCreate);
  const me = useQuery({ queryKey: ["me"], queryFn: () => getMe() });
  const badges = useQuery({ queryKey: ["badges"], queryFn: () => getBadges(), refetchInterval: 20000 });

  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-card/90 px-3 py-4 md:flex">
        <Link to="/" className="mb-4 flex items-center gap-2 px-2">
          <Mark className="h-11 w-11" />
          <Wordmark className="text-xl" />
        </Link>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = item.to === "/" ? path === "/" : path.startsWith(item.to);
            const count = "badge" in item ? badges.data?.[item.badge] ?? 0 : 0;
            return (
              <Link key={item.to} to={item.to} className="nav-link" data-active={active} aria-current={active ? "page" : undefined}>
                <Icon className="size-5" />
                <span className="flex-1">{item.label}</span>
                {count > 0 ? <span className="rounded-full bg-clay px-2 py-0.5 text-xs text-clay-ink tabular-nums">{count}</span> : null}
              </Link>
            );
          })}
        </nav>
        <button type="button" className="btn btn-primary mt-3 w-full" onClick={() => openCreate("post")}>
          <Plus className="size-4" /> Plant
        </button>
        <div className="mt-3 flex items-center justify-between gap-2 px-1">
          {me.data ? (
            <Link to="/u/$username" params={{ username: me.data.username }} className="truncate text-sm font-semibold">
              {me.data.displayName}
            </Link>
          ) : (
            <span className="text-sm text-muted">Your grove</span>
          )}
          <Link to="/settings" aria-label="Settings" className="btn-quiet">
            <Settings className="size-5" />
          </Link>
        </div>
        <div className="px-1 pt-2">
          <UserButton />
        </div>
      </aside>

      <div className="md:pl-60">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-paper/90 px-4 py-3 backdrop-blur md:hidden">
          <Link to="/" className="flex items-center gap-2">
            <Mark className="h-9 w-9" />
            <Wordmark className="text-xl" />
          </Link>
          <div className="flex items-center gap-1">
            <Link to="/explore" search={{ q: "" }} aria-label="Explore" className="btn-quiet"><Compass className="size-5" /></Link>
            <Link to="/notifications" aria-label="Notices" className="btn-quiet relative">
              <Bell className="size-5" />
              {(badges.data?.notifications ?? 0) > 0 ? <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-clay" /> : null}
            </Link>
          </div>
        </header>
        <div className="pb-24 md:pb-8">{children}</div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-card/95 px-1 py-1 backdrop-blur md:hidden">
        <Tab to="/" label="Home" icon={Home} active={path === "/"} />
        <Tab to="/explore" label="Explore" icon={Compass} active={path.startsWith("/explore")} />
        <button type="button" className="grid place-items-center" onClick={() => openCreate("post")} aria-label="Create">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-clay text-clay-ink">
            <Plus className="size-5" />
          </span>
        </button>
        <Tab to="/messages" label="Messages" icon={MessageCircle} active={path.startsWith("/messages")} dot={(badges.data?.messages ?? 0) > 0} />
        {me.data ? (
          <Link to="/u/$username" params={{ username: me.data.username }} className={`grid place-items-center py-1 text-xs font-semibold ${path.startsWith("/u/") ? "text-ink" : "text-muted"}`}>
            <span className="grid h-6 w-6 place-items-center rounded-full bg-moss-soft text-xs">£</span>
            You
          </Link>
        ) : (
          <Link to="/settings" className="grid place-items-center py-1 text-xs font-semibold text-muted">You</Link>
        )}
      </nav>
      <CreateSheet />
    </div>
  );
}

function Tab({
  to,
  label,
  icon: Icon,
  active,
  dot,
}: {
  to: "/" | "/explore" | "/messages";
  label: string;
  icon: typeof Home;
  active: boolean;
  dot?: boolean;
}) {
  return (
    <Link to={to} className={`relative grid place-items-center py-1 text-xs font-semibold ${active ? "text-ink" : "text-muted"}`} aria-label={label}>
      <Icon className="size-5" />
      <span>{label}</span>
      {dot ? <span className="absolute top-1 right-5 h-2 w-2 rounded-full bg-clay" /> : null}
    </Link>
  );
}
