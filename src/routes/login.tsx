import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient, GROK_PROVIDERS, signIn } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Mark, Splash, welcomeTall, welcomeWide, Wordmark } from "@/components/brand";

export const Route = createFileRoute("/login")({ component: LoginPage });

type EmailResult = { error: { message?: string } | null };

const emailAuth = authClient as unknown as {
  signUp: { email: (input: { email: string; password: string; name: string }) => Promise<EmailResult> };
  signIn: { email: (input: { email: string; password: string }) => Promise<EmailResult> };
};

function LoginPage() {
  const { user, isPending } = useCurrentUserState();
  const [mode, setMode] = useState<"in" | "up">("up");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (isPending) return <Splash />;
  if (user) return <Navigate to="/" />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = mode === "up"
        ? await emailAuth.signUp.email({ email, password, name: name || email.split("@")[0] || "Member" })
        : await emailAuth.signIn.email({ email, password });
      if (result.error) {
        setError(result.error.message || "That didn't work. Check the details and try again.");
        return;
      }
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="relative min-h-[46vh] lg:min-h-dvh">
        <img src={welcomeWide} alt="" className="absolute inset-0 hidden h-full w-full object-cover lg:block" />
        <img src={welcomeTall} alt="" className="absolute inset-0 h-full w-full object-cover lg:hidden" />
        <div className="scrim absolute inset-0" />
        <div className="relative z-10 flex h-full flex-col justify-end p-6 text-on-photo sm:p-10">
          <Mark className="h-24 w-24" />
          <Wordmark light className="mt-2 text-4xl sm:text-5xl" />
          <p className="mt-3 max-w-md text-lg text-on-photo">Pictures, a circle of people, and private notes. One grove. No ads.</p>
          <p className="mt-2 max-w-sm text-on-photo/85">Art and nature, kept for the ones you choose to walk with.</p>
        </div>
      </section>
      <section className="flex items-center bg-paper px-5 py-8 sm:px-10">
        <div className="mx-auto w-full max-w-md">
          <h1 className="font-display text-4xl">{mode === "up" ? "Come in." : "Welcome back."}</h1>
          <p className="mt-2 text-muted">
            {mode === "up" ? "Create an account that belongs only to you." : "Your grove is where you left it."}
          </p>
          <form className="mt-6 space-y-3" onSubmit={submit}>
            {mode === "up" ? (
              <label className="block text-sm font-semibold">
                Name
                <input className="field mt-1" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required />
              </label>
            ) : null}
            <label className="block text-sm font-semibold">
              Email
              <input className="field mt-1" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
            </label>
            <label className="block text-sm font-semibold">
              Password
              <input className="field mt-1" type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "up" ? "new-password" : "current-password"} required />
            </label>
            {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
            <button className="btn btn-primary w-full" type="submit" disabled={busy}>
              {busy ? "One moment…" : mode === "up" ? "Create your grove" : "Enter"}
            </button>
          </form>
          <button type="button" className="mt-3 text-sm font-semibold text-moss" onClick={() => { setMode(mode === "up" ? "in" : "up"); setError(""); }}>
            {mode === "up" ? "I already have a grove" : "New here? Create an account"}
          </button>
          <div className="my-5 flex items-center gap-3 text-sm text-muted">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>
          <div className="space-y-2">
            {GROK_PROVIDERS.map((provider) => (
              <button
                key={provider.providerId}
                type="button"
                className="btn btn-ghost w-full"
                onClick={() => void signIn(provider.providerId, { callbackURL: "/" })}
              >
                Continue with {provider.label}
              </button>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
