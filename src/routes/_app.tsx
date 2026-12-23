import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { Splash } from "@/components/brand";
import { Shell } from "@/components/shell";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/_app")({ component: AppLayout });

function AppLayout() {
  const { user, isPending } = useCurrentUserState();
  const path = useRouterState({ select: (state) => state.location.pathname });
  if (isPending) return <Splash />;
  if (!user) return <RedirectToSignIn />;
  const bare = path.startsWith("/reels") || path.startsWith("/live/");
  return bare ? <Outlet /> : (
    <Shell>
      <Outlet />
    </Shell>
  );
}
