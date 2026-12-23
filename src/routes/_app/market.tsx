import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { EmptyGrove, messageOf } from "@/components/brand";
import { useCreate } from "@/lib/social/create-store";
import { deleteListing, listListings, openThread } from "@/lib/social/server";

export const Route = createFileRoute("/_app/market")({ component: MarketPage });

function MarketPage() {
  const openCreate = useCreate((state) => state.openCreate);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = qc.getQueryData<{ userId: string }>(["me"]);
  const listings = useQuery({ queryKey: ["listings"], queryFn: () => listListings() });
  const talk = useMutation({
    mutationFn: (userId: string) => openThread({ data: { userId } }),
    onSuccess: (thread) => navigate({ to: "/messages/$conversationId", params: { conversationId: thread.id } }),
    onError: (error) => toast.error(messageOf(error)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteListing({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["listings"] }),
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-5">
      <div className="flex items-end justify-between">
        <h1 className="font-display text-4xl">Market</h1>
        <button type="button" className="btn btn-primary" onClick={() => openCreate("listing")}>List something</button>
      </div>
      {listings.isLoading ? <p className="text-muted">Loading the market…</p> : null}
      {listings.data?.length === 0 ? <EmptyGrove title="The stalls are empty." body="List a print, a plant, a spare lens. Buyers message you inside £pY Social." /> : null}
      <ul className="grid gap-3 sm:grid-cols-2">
        {listings.data?.map((item) => (
          <li key={item.id} className="grove overflow-hidden">
            {item.imageUrl ? <img src={item.imageUrl} alt="" className="h-40 w-full object-cover" /> : <div className="story-moss h-24" />}
            <div className="space-y-1 p-4">
              <h2 className="font-semibold">{item.title}</h2>
              <p className="font-display text-2xl tabular-nums">${(item.priceCents / 100).toFixed(2)}</p>
              <p className="text-sm text-muted">{item.details}</p>
              <p className="text-sm">@{item.sellerUsername}</p>
              {me?.userId === item.sellerId ? (
                <button type="button" className="btn btn-ghost" onClick={() => remove.mutate(item.id)}>Remove</button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={() => talk.mutate(item.sellerId)}>Message seller</button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
