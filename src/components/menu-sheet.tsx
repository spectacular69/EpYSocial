import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  Ban,
  Bell,
  Bookmark,
  CalendarDays,
  Clock,
  KeyRound,
  Lock,
  LogOut,
  Shield,
  Sparkles,
  Store,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Avatar, messageOf } from "@/components/brand";
import { authClient, signOut } from "@/lib/auth/client";
import { getMe, listBlocked, setBlock, updateProfile } from "@/lib/social/server";
import { formatSpent, readTime, writeTime } from "@/components/time-keeper";

type Theme = "light" | "dark" | "system";
type SessionRow = {
  id: string;
  token: string;
  createdAt: string | Date;
  ipAddress?: string | null;
  userAgent?: string | null;
};

const account = authClient as unknown as {
  changePassword: (input: { currentPassword: string; newPassword: string; revokeOtherSessions?: boolean }) => Promise<{ error: { message?: string } | null }>;
  listSessions: () => Promise<{ data?: SessionRow[] | null; error?: { message?: string } | null } | SessionRow[]>;
  revokeOtherSessions: () => Promise<{ error?: { message?: string } | null }>;
};

function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  localStorage.setItem("epy-theme", theme);
}

export function MenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: () => getMe(), enabled: open });
  const [theme, setTheme] = useState<Theme>("system");
  const [panel, setPanel] = useState<"home" | "login" | "password" | "activity" | "blocked" | "time">("home");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) setPanel("home");
    const stored = localStorage.getItem("epy-theme");
    if (stored === "light" || stored === "dark" || stored === "system") setTheme(stored);
  }, [open]);

  if (!open) return null;

  async function togglePrivate() {
    if (!me.data) return;
    try {
      await updateProfile({
        data: {
          displayName: me.data.displayName,
          username: me.data.username,
          bio: me.data.bio,
          location: me.data.location,
          website: me.data.website,
          accountType: me.data.accountType,
          isPrivate: !me.data.isPrivate,
          avatarUrl: me.data.avatarUrl,
          coverUrl: me.data.coverUrl,
        },
      });
      await qc.invalidateQueries({ queryKey: ["me"] });
      toast.success(me.data.isPrivate ? "Your grove is public" : "Your grove is private");
    } catch (error) {
      toast.error(messageOf(error));
    }
  }

  async function loadSessions() {
    setPanel("activity");
    setSessions(null);
    try {
      const result = await account.listSessions();
      const rows = Array.isArray(result) ? result : result.data ?? [];
      setSessions(rows);
    } catch (error) {
      toast.error(messageOf(error));
      setSessions([]);
    }
  }

  return (
    <div className="fixed inset-0 z-50 md:hidden">
      <button type="button" className="absolute inset-0 bg-ink/45" aria-label="Close menu" onClick={onClose} />
      <aside className="absolute inset-y-0 right-0 flex w-[min(100%,22rem)] flex-col bg-paper shadow-2xl">
        <header className="flex items-center justify-between px-4 py-4">
          <p className="kicker">Menu</p>
          <button type="button" className="btn-quiet" aria-label="Close" onClick={onClose}>
            <X className="size-5" />
          </button>
        </header>
        {me.data ? (
          <Link to="/u/$username" params={{ username: me.data.username }} onClick={onClose} className="mx-4 flex items-center gap-3 rounded-3xl bg-card p-3 ring-1 ring-line">
            <Avatar src={me.data.avatarUrl} name={me.data.displayName} />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{me.data.displayName}</span>
              <span className="block truncate text-sm text-muted">@{me.data.username}</span>
            </span>
          </Link>
        ) : null}

        <div className="mt-4 flex-1 space-y-5 overflow-y-auto px-4 pb-10">
          {panel === "home" ? (
            <>
              <Group title="You">
                {me.data ? (
                  <Row icon={UserRound} label="Edit personal information" hint="Name, portrait, bio, place" to="/u/$username" params={{ username: me.data.username }} hash="edit" onClick={onClose} />
                ) : null}
                <button type="button" className="menu-row" onClick={() => void togglePrivate()}>
                  <Lock className="size-4" />
                  <span>
                    <span className="block font-semibold">{me.data?.isPrivate ? "Private account" : "Public account"}</span>
                    <span className="block text-xs text-muted">{me.data?.isPrivate ? "Only people you approve can see posts." : "Anyone in the grove can find you."}</span>
                  </span>
                </button>
              </Group>
              <Group title="Login">
                <button type="button" className="menu-row" onClick={() => setPanel("login")}>
                  <Shield className="size-4" />
                  <span>
                    <span className="block font-semibold">Login information</span>
                    <span className="block text-xs text-muted">Email and the name you sign in with</span>
                  </span>
                </button>
                <button type="button" className="menu-row" onClick={() => setPanel("password")}>
                  <KeyRound className="size-4" />
                  <span>
                    <span className="block font-semibold">Password</span>
                    <span className="block text-xs text-muted">Change the key to this grove</span>
                  </span>
                </button>
                <Row icon={BadgeCheck} label="Verification" hint="Request a blue or gold mark" to="/verify" onClick={onClose} />
                {me.data?.canManage ? <Row icon={Shield} label="Desk" hint="Review applications. Not shown on your profile." to="/desk" onClick={onClose} /> : null}
                <button type="button" className="menu-row" onClick={() => void loadSessions()}>
                  <Shield className="size-4" />
                  <span>
                    <span className="block font-semibold">Login activity</span>
                    <span className="block text-xs text-muted">Devices that are still signed in</span>
                  </span>
                </button>
              </Group>
              <Group title="Care">
                <button type="button" className="menu-row" onClick={() => setPanel("time")}>
                  <Clock className="size-4" />
                  <span>
                    <span className="block font-semibold">Time</span>
                    <span className="block text-xs text-muted">How long you've been here today, and a daily limit</span>
                  </span>
                </button>
                <button type="button" className="menu-row" onClick={() => setPanel("blocked")}>
                  <Ban className="size-4" />
                  <span>
                    <span className="block font-semibold">Blocked</span>
                    <span className="block text-xs text-muted">People who can't see you, and you can't see them</span>
                  </span>
                </button>
              </Group>
              <Group title="Activity">
                <Row icon={Bell} label="Notices" to="/notifications" onClick={onClose} />
                <Row icon={Bookmark} label="Saved" to="/saved" onClick={onClose} />
                <Row icon={Users} label="Groves" to="/groups" onClick={onClose} />
                <Row icon={CalendarDays} label="Gatherings" to="/events" onClick={onClose} />
                <Row icon={Store} label="Market" to="/market" onClick={onClose} />
                <Row icon={Sparkles} label="£pYAI" to="/ai" onClick={onClose} />
              </Group>
              <Group title="Light">
                <div className="flex gap-2 px-1">
                  {(["light", "dark", "system"] as const).map((item) => (
                    <button key={item} type="button" className={`btn flex-1 capitalize ${theme === item ? "btn-moss" : "btn-ghost"}`} onClick={() => { setTheme(item); applyTheme(item); }}>
                      {item}
                    </button>
                  ))}
                </div>
              </Group>
              <button
                type="button"
                className="menu-row text-danger"
                onClick={() => {
                  setBusy(true);
                  void signOut("/login").catch(() => setBusy(false));
                }}
                disabled={busy}
              >
                <LogOut className="size-4" />
                <span className="font-semibold">{busy ? "Signing out…" : "Sign out"}</span>
              </button>
            </>
          ) : null}

          {panel === "login" ? (
            <Panel title="Login information" onBack={() => setPanel("home")}>
              <p className="text-sm text-muted">This is the account that opens the grove. It is not shown on your public profile.</p>
              <p className="font-semibold">{me.data?.email || "No email on this session"}</p>
              <p className="text-sm">@{me.data?.username}</p>
            </Panel>
          ) : null}

          {panel === "password" ? (
            <Panel title="Password" onBack={() => setPanel("home")}>
              <form
                className="space-y-2"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const result = await account.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: false });
                  if (result.error) toast.error(result.error.message || "Could not change password.");
                  else {
                    toast.success("Password updated");
                    setCurrent("");
                    setNext("");
                    setPanel("home");
                  }
                }}
              >
                <input className="field" type="password" placeholder="Current password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" required />
                <input className="field" type="password" minLength={8} placeholder="New password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" required />
                <button className="btn btn-primary w-full" type="submit">Update password</button>
              </form>
            </Panel>
          ) : null}

          {panel === "time" ? <TimePanel userId={me.data?.userId} onBack={() => setPanel("home")} /> : null}
          {panel === "blocked" ? <BlockedPanel onBack={() => setPanel("home")} onClose={onClose} /> : null}
          {panel === "activity" ? (
            <Panel title="Login activity" onBack={() => setPanel("home")}>
              {sessions === null ? <p className="text-sm text-muted">Looking up devices…</p> : null}
              {sessions?.length === 0 ? <p className="text-sm text-muted">No other sessions to show.</p> : null}
              <ul className="space-y-2">
                {sessions?.map((session) => (
                  <li key={session.id} className="rounded-2xl bg-card p-3 ring-1 ring-line">
                    <p className="text-sm font-semibold">{deviceOf(session.userAgent)}</p>
                    <p className="text-xs text-muted">{session.ipAddress || "IP hidden"} · {when(session.createdAt)}</p>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="btn btn-ghost w-full"
                onClick={async () => {
                  const result = await account.revokeOtherSessions();
                  if (result.error) toast.error(result.error.message || "Could not sign out the others.");
                  else {
                    toast.success("Other devices were signed out");
                    await loadSessions();
                  }
                }}
              >
                Sign out other devices
              </button>
            </Panel>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="kicker mb-2">{title}</h2>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

function Row({
  icon: Icon,
  label,
  hint,
  to,
  params,
  hash,
  onClick,
}: {
  icon: typeof Bell;
  label: string;
  hint?: string;
  to: "/notifications" | "/saved" | "/groups" | "/events" | "/market" | "/ai" | "/u/$username" | "/verify" | "/desk";
  params?: { username: string };
  hash?: string;
  onClick: () => void;
}) {
  return (
    <Link to={to} params={params as never} hash={hash} onClick={onClick} className="menu-row">
      <Icon className="size-4" />
      <span>
        <span className="block font-semibold">{label}</span>
        {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
      </span>
    </Link>
  );
}

function Panel({ title, onBack, children }: { title: string; onBack: () => void; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <button type="button" className="text-sm font-semibold text-moss" onClick={onBack}>Back</button>
      <h2 className="font-display text-3xl">{title}</h2>
      {children}
    </section>
  );
}

function TimePanel({ userId, onBack }: { userId?: string; onBack: () => void }) {
  const [limit, setLimit] = useState(0);
  const [spent, setSpent] = useState("Under a minute");
  useEffect(() => {
    if (!userId) return;
    const state = readTime(userId);
    setLimit(state.limitMin);
    setSpent(formatSpent(state.seconds));
  }, [userId]);
  const choices = [0, 15, 30, 45, 60, 120];
  return (
    <Panel title="Time" onBack={onBack}>
      <p className="text-sm text-muted">Today in the grove, on this device.</p>
      <p className="font-display text-4xl">{spent}</p>
      <p className="text-sm font-semibold">Daily limit</p>
      <div className="grid grid-cols-3 gap-2">
        {choices.map((minutes) => (
          <button
            key={minutes}
            type="button"
            className={`btn ${limit === minutes ? "btn-moss" : "btn-ghost"}`}
            onClick={() => {
              if (!userId) return;
              const state = readTime(userId);
              state.limitMin = minutes;
              state.snoozeUntil = 0;
              writeTime(userId, state);
              setLimit(minutes);
            }}
          >
            {minutes === 0 ? "Off" : minutes < 60 ? `${minutes}m` : `${minutes / 60}h`}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted">When the limit arrives, the grove asks if you want to stay. It never locks you out.</p>
    </Panel>
  );
}

function BlockedPanel({ onBack, onClose }: { onBack: () => void; onClose: () => void }) {
  const qc = useQueryClient();
  const people = useQuery({ queryKey: ["blocked"], queryFn: () => listBlocked() });
  const unblock = useMutation({
    mutationFn: (userId: string) => setBlock({ data: { userId, on: false } }),
    onSuccess: async () => {
      toast.success("Unblocked");
      await qc.invalidateQueries({ queryKey: ["blocked"] });
      await qc.invalidateQueries({ queryKey: ["feed"] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <Panel title="Blocked" onBack={onBack}>
      <p className="text-sm text-muted">They won't see your posts, stories, or messages, and you won't see theirs. They are not told.</p>
      {people.isLoading ? <p className="text-sm text-muted">Loading…</p> : null}
      {people.data?.length === 0 ? <p className="text-sm text-muted">You haven't blocked anyone.</p> : null}
      <ul className="space-y-2">
        {people.data?.map((person) => (
          <li key={person.userId} className="flex items-center gap-2 rounded-2xl bg-card p-3 ring-1 ring-line">
            <Link to="/u/$username" params={{ username: person.username }} onClick={onClose}>
              <Avatar src={person.avatarUrl} name={person.displayName} className="h-10 w-10" />
            </Link>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{person.displayName}</span>
              <span className="block truncate text-xs text-muted">@{person.username}</span>
            </span>
            <button type="button" className="btn btn-ghost px-3" disabled={unblock.isPending} onClick={() => unblock.mutate(person.userId)}>
              Unblock
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function deviceOf(agent?: string | null) {
  if (!agent) return "This device";
  if (/iPhone|iPad/.test(agent)) return "iPhone or iPad";
  if (/Android/.test(agent)) return "Android";
  if (/Mac/.test(agent)) return "Mac";
  if (/Windows/.test(agent)) return "Windows";
  return "A browser";
}

function when(value: string | Date) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
