import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { authClient, GROK_PROVIDERS, signIn } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Mark, Splash, welcomeTall, welcomeWide, Wordmark } from "@/components/brand";

export const Route = createFileRoute("/login")({ component: LoginPage });

type EmailResult = { error: { message?: string; code?: string } | null };

const emailAuth = authClient as unknown as {
  signUp: { email: (input: { email: string; password: string; name: string }) => Promise<EmailResult> };
  signIn: { email: (input: { email: string; password: string }) => Promise<EmailResult> };
};

function friendlyAuthError(error: { message?: string; code?: string } | null | undefined) {
  const blob = `${error?.code ?? ""} ${error?.message ?? ""}`;
  if (/already exists|USER_ALREADY/i.test(blob)) return "An account with that email already exists. Sign in instead.";
  if (/INVALID_EMAIL_OR_PASSWORD|invalid email or password/i.test(blob)) return "That email or password isn't right.";
  if (/PASSWORD_TOO_SHORT|too short|too_short/i.test(blob)) return "Use at least 8 characters.";
  if (/invalid origin/i.test(blob)) return "This address isn't allowed to sign in. Open £pY Social from its home screen icon and try again.";
  if (/account.?not.?linked/i.test(blob)) return "That email already has a grove. Sign in with your password, then connect Google or X from the menu.";
  return error?.message || "That didn't work. Check the details and try again.";
}

function oauthErrorMessage(code: string) {
  const known: Record<string, string> = {
    account_not_linked: "That email already has a grove. Sign in with your password, then connect Google or X from the menu.",
    access_denied: "Sign-in was cancelled.",
    email_is_missing: "That account didn't share an email address, so a grove couldn't be opened.",
    name_is_missing: "That account didn't share a name. Create your grove with email, then add the name yourself.",
    email_doesnt_match: "That provider uses a different email than this grove, so it wasn't connected.",
    "email_doesn't_match": "That provider uses a different email than this grove, so it wasn't connected.",
    oauth_code_verification_failed: "Google or X could not finish signing in on this website. Email and password still work.",
    signup_disabled: "New groves can't be opened with that provider right now.",
    unable_to_link_account: "Those accounts couldn't be connected.",
    user_info_is_missing: "The provider didn't return an account. Try again, or use email.",
  };
  return known[code] || "Sign-in didn't finish. Try again, or use email and password.";
}

function LoginPage() {
  const { user, isPending } = useCurrentUserState();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code) setError(oauthErrorMessage(code));
  }, []);

  if (isPending) return <Splash />;
  if (user) return <Navigate to="/" />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (mode === "up" && name.trim().length < 1) {
      setError("Add the name people should see.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (mode === "up" && password !== confirm) {
      setError("Those passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      const result = mode === "up"
        ? await emailAuth.signUp.email({ email: email.trim(), password, name: name.trim() })
        : await emailAuth.signIn.email({ email: email.trim(), password });
      if (result.error) {
        setError(friendlyAuthError(result.error));
        return;
      }
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? friendlyAuthError({ message: err.message }) : "That didn't work.");
    } finally {
      setBusy(false);
    }
  }

  async function social(providerId: string) {
    setError("");
    setBusy(true);
    try {
      await signIn(providerId, { callbackURL: "/", errorCallbackURL: "/login" });
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : "That sign-in didn't finish.");
    }
  }

  return (
    <main className="relative grid min-h-dvh lg:grid-cols-[1.15fr_0.85fr]">
      <section className="relative min-h-[34vh] lg:min-h-dvh">
        <img src={welcomeWide} alt="" className="absolute inset-0 hidden h-full w-full object-cover lg:block" />
        <img src={welcomeTall} alt="" className="absolute inset-0 h-full w-full object-cover lg:hidden" />
        <div className="scrim absolute inset-0" />
        <div className="relative z-10 flex h-full flex-col justify-between p-6 text-on-photo sm:p-10">
          <div className="flex items-center gap-3">
            <Mark className="h-14 w-14" />
            <Wordmark light className="text-3xl" />
          </div>
          <div className="max-w-md">
            <p className="kicker text-gold">Enter</p>
            <h1 className="mt-2 font-display text-4xl leading-tight sm:text-5xl">Your grove starts at the door.</h1>
            <p className="mt-3 text-lg text-on-photo/90">Pictures, a circle of people, and private notes. One account. No ads.</p>
          </div>
        </div>
      </section>

      <section className="flex items-center bg-paper px-5 py-8 sm:px-8">
        <div className="grove mx-auto w-full max-w-md p-5 sm:p-7">
          <p className="kicker">Login</p>
          <h2 className="mt-1 font-display text-3xl">{mode === "in" ? "Welcome back." : "Create your grove."}</h2>
          <div className="mt-4 grid grid-cols-2 gap-1 rounded-full bg-paper p-1" role="tablist" aria-label="Account">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "in"}
              className={`btn ${mode === "in" ? "btn-moss" : "btn-quiet"}`}
              onClick={() => { setMode("in"); setError(""); }}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "up"}
              className={`btn ${mode === "up" ? "btn-moss" : "btn-quiet"}`}
              onClick={() => { setMode("up"); setError(""); }}
            >
              Create account
            </button>
          </div>

          <form className="mt-5 space-y-3" onSubmit={submit} noValidate>
            {mode === "up" ? (
              <label className="block text-sm font-semibold">
                Name
                <input className="field mt-1" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder="What should people call you?" required />
              </label>
            ) : null}
            <label className="block text-sm font-semibold">
              Email
              <input className="field mt-1" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@example.com" required />
            </label>
            <label className="block text-sm font-semibold" htmlFor="grove-password">
              Password
            </label>
            <span className="relative mt-1 block">
              <input
                id="grove-password"
                className="field pr-12"
                type={showPassword ? "text" : "password"}
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === "up" ? "new-password" : "current-password"}
                placeholder={mode === "up" ? "At least 8 characters" : "Your password"}
                required
              />
              <button
                type="button"
                className="btn-quiet absolute top-1/2 right-1 -translate-y-1/2"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </span>
            {mode === "up" ? (
              <label className="block text-sm font-semibold">
                Confirm password
                <input
                  className="field mt-1"
                  type={showPassword ? "text" : "password"}
                  minLength={8}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  autoComplete="new-password"
                  placeholder="Type it once more"
                  required
                />
              </label>
            ) : null}
            {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
            <button className="btn btn-primary w-full" type="submit" disabled={busy}>
              {busy ? "One moment…" : mode === "up" ? "Create your grove" : "Sign in"}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-sm text-muted">
            <span className="h-px flex-1 bg-line" />
            or continue with
            <span className="h-px flex-1 bg-line" />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {GROK_PROVIDERS.map((provider) => (
              <button
                key={provider.providerId}
                type="button"
                className="btn btn-ghost w-full"
                disabled={busy}
                onClick={() => void social(provider.providerId)}
              >
                Continue with {provider.label}
              </button>
            ))}
          </div>
          <p className="mt-4 text-center text-xs text-muted">A private account. Your pictures, your circle, your whispers.</p>
        </div>
      </section>
    </main>
  );
}
