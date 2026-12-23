import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Mark, messageOf } from "@/components/brand";
import { askAi, listAi } from "@/lib/social/server";

export const Route = createFileRoute("/_app/ai")({ component: AiPage });

const MODES = [
  { id: "chat", label: "Ask" },
  { id: "caption", label: "Caption" },
  { id: "hashtags", label: "Hashtags" },
  { id: "ideas", label: "Ideas" },
  { id: "rewrite", label: "Rewrite" },
] as const;

function AiPage() {
  const qc = useQueryClient();
  const history = useQuery({ queryKey: ["ai"], queryFn: () => listAi() });
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("chat");
  const ask = useMutation({
    mutationFn: () => askAi({ data: { prompt, mode } }),
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setPrompt("");
      await qc.invalidateQueries({ queryKey: ["ai"] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-xl flex-col px-4 py-5">
      <h1 className="font-display text-4xl">£pYAI</h1>
      <p className="mt-1 text-muted">Captions, ideas, rewrites. Nothing is sent until you ask.</p>
      <div className="mt-4 flex-1 space-y-3">
        {history.isLoading ? <p className="text-muted">Loading your notes…</p> : null}
        {!history.data?.length && !ask.isPending ? (
          <div className="grove px-5 py-8 text-center">
            <Mark className="mx-auto h-24 w-24" />
            <p className="mt-3 font-display text-2xl">What should £pYAI help with?</p>
          </div>
        ) : null}
        {history.data?.map((turn) => (
          <div key={turn.id} className={`rounded-2xl px-4 py-3 ${turn.role === "assistant" ? "bg-moss-soft" : "bg-card border border-line"}`}>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{turn.role === "assistant" ? "£pYAI" : "You"}</p>
            <p className="mt-1 whitespace-pre-wrap">{turn.content}</p>
          </div>
        ))}
      </div>
      <div className="sticky bottom-20 mt-4 space-y-2 md:bottom-4">
        <div className="flex gap-2 overflow-x-auto">
          {MODES.map((item) => (
            <button key={item.id} type="button" className={`btn shrink-0 ${mode === item.id ? "btn-moss" : "btn-ghost"}`} onClick={() => setMode(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (prompt.trim()) ask.mutate(); }}>
          <textarea className="field min-h-11 flex-1" rows={2} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Ask anything for your next post" />
          <button className="btn btn-primary" disabled={ask.isPending || !prompt.trim()}>{ask.isPending ? "…" : "Ask"}</button>
        </form>
      </div>
    </div>
  );
}
