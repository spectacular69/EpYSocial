import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { EmptyGrove } from "@/components/brand";
import { useCreate } from "@/lib/social/create-store";
import { listGroups } from "@/lib/social/server";

export const Route = createFileRoute("/_app/groups")({ component: GroupsPage });

function GroupsPage() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const openCreate = useCreate((state) => state.openCreate);
  const groups = useQuery({ queryKey: ["groups"], queryFn: () => listGroups() });
  const mine = groups.data?.filter((group) => group.myStatus === "active") ?? [];
  const discover = groups.data?.filter((group) => group.myStatus !== "active") ?? [];
  if (path.startsWith("/groups/")) return <Outlet />;
  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 py-5">
      <div className="flex items-end justify-between gap-3">
        <h1 className="font-display text-4xl">Groves</h1>
        <button type="button" className="btn btn-primary" onClick={() => openCreate("group")}>New grove</button>
      </div>
      {groups.isLoading ? <p className="text-muted">Loading groves…</p> : null}
      {!groups.isLoading && !groups.data?.length ? (
        <EmptyGrove title="No groves yet." body="A grove is a small community — public, private, or hidden. Start one for the people who share your craft." />
      ) : null}
      <GroupSection title="Yours" groups={mine} />
      <GroupSection title="Discover" groups={discover} />
    </div>
  );
}

function GroupSection({ title, groups }: { title: string; groups: { id: string; slug: string; name: string; description: string; memberCount: number; privacy: string }[] }) {
  if (!groups.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      {groups.map((group) => (
        <Link key={group.id} to="/groups/$slug" params={{ slug: group.slug }} className="grove block p-4">
          <span className="font-semibold">{group.name}</span>
          <span className="mt-1 block text-sm text-muted">{group.description || "A quiet corner."}</span>
          <span className="mt-2 block text-xs text-muted tabular-nums">{group.memberCount} members · {group.privacy}</span>
        </Link>
      ))}
    </section>
  );
}
