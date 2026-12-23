import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  Bookmark,
  CalendarDays,
  Clock,
  Clapperboard,
  Compass,
  Home,
  Menu,
  MessageCircle,
  Plus,
  Search,
  Settings,
  Sparkles,
  Store,
  Users,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Mark, Wordmark, Avatar } from "@/components/brand";
import { CreateSheet } from "@/components/create-sheet";
import { MenuSheet } from "@/components/menu-sheet";
import { PwaUpdates } from "@/components/pwa";
import { TimeKeeper } from "@/components/time-keeper";
import { UserButton } from "@/lib/auth/gates";
import { useCreate } from "@/lib/social/create-store";
import { getBadges, getMe } from "@/lib/social/server";

const NAV = [
  { to: "/", label: "Home", icon: Home },
  { to: "/explore", label: "Explore", icon: Compass },
  { to: "/reels", label: "Reels", icon: Clapperboard },
  { to: "/messages", label: "Messages", icon: MessageCircle, badge: "messages" as const },
  { to: "/groups", label: "Groves", icon: Users },
  { to: "/ai", label: "£pYAI", icon: Sparkles },
  { to: "/notifications", label: "Notices", icon: Bell, badge: "notifications" as const },
  { to: "/events", label: "Gatherings", icon: CalendarDays },
  { to: "/market", label: "Market", icon: Store },
  { to: "/saved", label: "Saved", icon: Bookmark },
  { to: "/time", label: "Time", icon: Clock },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const openCreate = useCreate((state) => state.openCreate);
  const me = useQuery({ queryKey: ["me"], queryFn: () => getMe() });
  const badges = useQuery({ queryKey: ["badges"], queryFn: () => getBadges(), refetchInterval: 20000 });
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [path]);

  function openSearch() {
    const field = document.getElementById("grove-search");
    if (field instanceof HTMLInputElement) {
      field.focus();
      field.scrollIntoView({ block: "center" });
      return;
    }
    void navigate({ to: "/explore", search: { q: "", focus: "1" } });
  }

  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-line bg-card/90 px-3 py-4 md:flex">
        <Link to="/" className="mb-4 flex items-center gap-2 px-2">
          <Mark className="h-11 w-11" />
          <Wordmark className="whitespace-nowrap text-xl" />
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
            <Link to="/u/$username" params={{ username: me.data.username }} className="min-w-0 truncate">
              <span className="block truncate text-sm font-semibold">{me.data.displayName}</span>
              <span className="block truncate text-xs text-muted">My profile</span>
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

      <div className="min-w-0 md:pl-60">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-line bg-paper/90 px-3 py-3 backdrop-blur md:hidden">
          <Link to="/" className="flex min-w-0 items-center gap-2">
            <Mark className="h-9 w-9 shrink-0" />
            <Wordmark className="truncate text-xl" />
          </Link>
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Search" className="btn-quiet" onClick={openSearch}>
              <Search className="size-5" />
            </button>
            <Link to="/notifications" aria-label="Notices" className="btn-quiet relative">
              <Bell className="size-5" />
              {(badges.data?.notifications ?? 0) > 0 ? <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-clay" /> : null}
            </Link>
            <button type="button" aria-label="Menu" className="btn-quiet" onClick={() => setMenuOpen(true)}>
              <Menu className="size-5" />
            </button>
            {me.data ? (
              <Link to="/u/$username" params={{ username: me.data.username }} aria-label="My profile" className="btn-quiet">
                <Avatar src={me.data.avatarUrl} name={me.data.displayName} className="h-8 w-8" />
              </Link>
            ) : null}
          </div>
        </header>
        <div className="phone-fit">
          <PwaUpdates />
          {children}
        </div>
      </div>

      <nav className="dock md:hidden" aria-label="Primary">
        <Tab to="/" label="Home" icon={Home} active={path === "/"} tone="gold" />
        <Tab to="/explore" label="Explore" icon={Compass} active={path.startsWith("/explore")} tone="moss" />
        <button type="button" className="dock-create" onClick={() => openCreate("post")} aria-label="Create">
          <Plus className="size-6" />
        </button>
        <Tab to="/ai" label="£pYAI" icon={Sparkles} active={path.startsWith("/ai")} tone="gold" />
        <Tab to="/messages" label="Messages" icon={MessageCircle} active={path.startsWith("/messages")} tone="clay" dot={(badges.data?.messages ?? 0) > 0} />
      </nav>
      <CreateSheet />
      <MenuSheet open={menuOpen} onClose={() => setMenuOpen(false)} />
      {me.data ? <TimeKeeper userId={me.data.userId} path={path} /> : null}
    </div>
  );
}

function Tab({
  to,
  label,
  icon: Icon,
  active,
  dot,
  tone,
}: {
  to: "/" | "/explore" | "/messages" | "/ai";
  label: string;
  icon: typeof Home;
  active: boolean;
  dot?: boolean;
  tone: "gold" | "moss" | "clay";
}) {
  return (
    <Link to={to} className="dock-tab" aria-label={label} data-active={active} data-tone={tone}>
      <Icon className="size-7" strokeWidth={2.6} />
      <span>{label === "£pYAI" ? "£pY" : label}</span>
      {dot ? <span className="dock-dot" /> : null}
    </Link>
  );
}
