import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, messageOf } from "@/components/brand";
import { getMe, myVerification, submitVerification } from "@/lib/social/server";

export const Route = createFileRoute("/_app/verify")({ component: VerifyPage });

function VerifyPage() {
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: () => getMe() });
  const current = useQuery({ queryKey: ["verification"], queryFn: () => myVerification() });
  const [kind, setKind] = useState<"individual" | "organization">("individual");
  const [legalName, setLegalName] = useState("");
  const [website, setWebsite] = useState("");
  const [explanation, setExplanation] = useState("");
  const appeal = current.data?.status === "rejected";
  const open = current.data?.status === "pending" || current.data?.status === "appeal";
  const send = useMutation({
    mutationFn: () => submitVerification({ data: { kind, legalName, website, explanation, appeal } }),
    onSuccess: async () => {
      toast.success(appeal ? "Appeal sent" : "Application sent");
      setExplanation("");
      await qc.invalidateQueries({ queryKey: ["verification"] });
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 py-5">
      <div>
        <p className="kicker">Trust</p>
        <h1 className="font-display text-4xl">Verification</h1>
        <p className="mt-1 text-sm text-muted">A person gets a blue mark. An organization gets a gold mark. The founder mark is not something you can request.</p>
      </div>
      {me.data ? (
        <p className="flex items-center gap-2 text-sm">
          Your mark <Badge kind={me.data.badge} />
          {me.data.badge === "none" ? <span className="text-muted">None yet</span> : null}
        </p>
      ) : null}
      {current.data ? (
        <section className="grove space-y-1 p-4">
          <p className="font-semibold capitalize">{labelStatus(current.data.status)}</p>
          <p className="text-sm text-muted">{current.data.kind === "organization" ? "Organization" : "Individual"} · {current.data.legalName}</p>
          {current.data.decisionNote ? <p className="text-sm">{current.data.decisionNote}</p> : null}
        </section>
      ) : null}
      {open ? <p className="text-sm text-muted">This application is with the desk. You will get a notice when it moves.</p> : (
        <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); send.mutate(); }}>
          <div className="flex gap-2">
            {(["individual", "organization"] as const).map((item) => (
              <button key={item} type="button" className={`btn capitalize ${kind === item ? "btn-moss" : "btn-ghost"}`} onClick={() => setKind(item)}>{item}</button>
            ))}
          </div>
          <input className="field" placeholder={kind === "organization" ? "Organization name" : "Your name"} value={legalName} onChange={(event) => setLegalName(event.target.value)} required />
          <input className="field" placeholder="Website, if you have one" value={website} onChange={(event) => setWebsite(event.target.value)} />
          <textarea className="field min-h-28" placeholder={appeal ? "Why the decision should be looked at again" : "Why this account is authentic"} value={explanation} onChange={(event) => setExplanation(event.target.value)} required />
          <p className="text-xs text-muted">Do not paste identity documents here. This grove does not have a private vault for them yet. Write what can be checked, such as a public page.</p>
          <button className="btn btn-primary" disabled={send.isPending}>{appeal ? "Send appeal" : current.data?.status === "info" ? "Send the extra detail" : "Submit"}</button>
        </form>
      )}
      {me.data?.canManage ? <Link to="/desk" className="text-sm font-semibold text-moss">Open the desk</Link> : null}
    </div>
  );
}

function labelStatus(status: string) {
  if (status === "pending") return "Pending review";
  if (status === "info") return "More information requested";
  if (status === "approved") return "Approved";
  if (status === "rejected") return "Not approved";
  if (status === "appeal") return "Appeal submitted";
  return status;
}
