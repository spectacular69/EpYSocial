import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { messageOf } from "@/components/brand";
import { authClient } from "@/lib/auth/client";
import { UserButton } from "@/lib/auth/gates";
import { getMe, updateProfile } from "@/lib/social/server";

export const Route = createFileRoute("/_app/settings")({ component: SettingsPage });

type Theme = "light" | "dark" | "system";

const passwords = authClient as unknown as {
  changePassword: (input: { currentPassword: string; newPassword: string; revokeOtherSessions?: boolean }) => Promise<{ error: { message?: string } | null }>;
};

function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  localStorage.setItem("epy-theme", theme);
}

function SettingsPage() {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: () => getMe() });
  const [theme, setTheme] = useState<Theme>("system");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  useEffect(() => {
    const stored = localStorage.getItem("epy-theme");
    if (stored === "light" || stored === "dark" || stored === "system") setTheme(stored);
  }, []);
  const privacy = useMutation({
    mutationFn: () => {
      if (!me.data) throw new Error("Still loading your grove.");
      return updateProfile({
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
    },
    onSuccess: async () => {
      toast.success("Privacy updated");
      await qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-5">
      <h1 className="font-display text-4xl">Settings</h1>
      <section className="grove space-y-3 p-4">
        <h2 className="font-semibold">Light</h2>
        <div className="flex gap-2">
          {(["light", "dark", "system"] as const).map((item) => (
            <button key={item} type="button" className={`btn capitalize ${theme === item ? "btn-moss" : "btn-ghost"}`} onClick={() => { setTheme(item); applyTheme(item); }}>
              {item}
            </button>
          ))}
        </div>
      </section>
      <section className="grove space-y-2 p-4">
        <h2 className="font-semibold">Account</h2>
        <p className="text-sm text-muted">{me.data?.email}</p>
        <p className="text-sm">@{me.data?.username} · {me.data?.isPrivate ? "Private" : "Public"}</p>
        <button type="button" className="btn btn-ghost" onClick={() => privacy.mutate()} disabled={!me.data || privacy.isPending}>
          {me.data?.isPrivate ? "Make public" : "Make private"}
        </button>
      </section>
      <section className="grove space-y-3 p-4">
        <h2 className="font-semibold">Password</h2>
        <form
          className="space-y-2"
          onSubmit={async (event) => {
            event.preventDefault();
            const result = await passwords.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: false });
            if (result.error) toast.error(result.error.message || "Could not change password.");
            else {
              toast.success("Password updated");
              setCurrent("");
              setNext("");
            }
          }}
        >
          <input className="field" type="password" placeholder="Current password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" />
          <input className="field" type="password" minLength={8} placeholder="New password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" />
          <button className="btn btn-primary" type="submit">Update password</button>
        </form>
      </section>
      <section className="grove p-4">
        <h2 className="mb-2 font-semibold">Leave</h2>
        <UserButton />
      </section>
    </div>
  );
}
