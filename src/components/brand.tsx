import mark from "@/assets/mark.png";
import wide from "@/assets/welcome-wide.jpg";
import tall from "@/assets/welcome-tall.jpg";

export function Mark({ className = "h-14 w-14" }: { className?: string }) {
  return <img src={mark} alt="" className={`object-contain ${className}`} />;
}

export function Wordmark({ light = false, className = "" }: { light?: boolean; className?: string }) {
  const mark = light ? "text-gold" : "text-clay";
  const rest = light ? "text-on-photo" : "text-ink";
  const quiet = light ? "text-on-photo/80" : "text-muted";
  return (
    <span className={`inline-block max-w-full font-display text-2xl tracking-tight ${rest} ${className}`}>
      <span className={mark}>£</span>pY
      <span className={`ml-1 font-sans text-[0.55em] font-medium tracking-normal ${quiet}`}>Social</span>
    </span>
  );
}

export function Badge({ kind }: { kind?: "none" | "blue" | "gold" | "founder" | null }) {
  if (!kind || kind === "none") return null;
  const label = kind === "founder" ? "Official founder of £pY" : kind === "gold" ? "Verified organization" : "Verified";
  const tone = kind === "blue" ? "bg-[#2f6ea8] text-white" : "bg-gold text-ink";
  return (
    <span title={label} aria-label={label} className={`inline-grid h-4 w-4 shrink-0 place-items-center rounded-full text-[9px] font-black ${tone}`}>
      {kind === "founder" ? "£" : "✓"}
    </span>
  );
}

export function Splash() {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden">
      <img src={wide} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="scrim absolute inset-0" />
      <div className="relative z-10 flex flex-col items-center px-6 text-center text-on-photo">
        <Mark className="h-28 w-28" />
        <Wordmark light className="mt-2 text-4xl" />
        <p className="mt-3 max-w-xs text-on-photo/90">Opening the grove…</p>
      </div>
    </main>
  );
}

export function messageOf(error: unknown) {
  return error instanceof Error && error.message ? error.message : "Something went wrong. Try again.";
}

export function timeAgo(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const diff = Date.now() - date.getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.round(hr / 24);
  if (day < 14) return `${day}d`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function Avatar({
  src,
  name,
  className = "h-11 w-11",
}: {
  src: string | null;
  name: string;
  className?: string;
}) {
  if (src) return <img src={src} alt="" className={`${className} rounded-full object-cover`} />;
  return (
    <span className={`${className} grid place-items-center rounded-full bg-moss-soft font-display text-moss`}>
      {(name || "?").slice(0, 1).toUpperCase()}
    </span>
  );
}

export function EmptyGrove({ title, body }: { title: string; body: string }) {
  return (
    <div className="grove overflow-hidden">
      <img src={tall} alt="" className="h-52 w-full object-cover" />
      <div className="space-y-2 p-5">
        <h2 className="font-display text-2xl">{title}</h2>
        <p className="text-muted">{body}</p>
      </div>
    </div>
  );
}

export function Skeletons() {
  return (
    <div className="space-y-3" aria-hidden="true">
      <div className="grove h-28 animate-pulse" />
      <div className="grove h-64 animate-pulse" />
      <div className="grove h-64 animate-pulse" />
    </div>
  );
}

export { wide as welcomeWide, tall as welcomeTall };
