import { useEffect, useState } from "react";

export type TimeState = {
  day: string;
  seconds: number;
  limitMin: number;
  snoozeUntil: number;
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function readTime(userId: string): TimeState {
  const fresh: TimeState = { day: today(), seconds: 0, limitMin: 0, snoozeUntil: 0 };
  try {
    const raw = localStorage.getItem(`epy-time:${userId}`);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw) as TimeState;
    if (parsed.day !== today()) return { ...fresh, limitMin: parsed.limitMin || 0 };
    return {
      day: today(),
      seconds: Number(parsed.seconds) || 0,
      limitMin: Number(parsed.limitMin) || 0,
      snoozeUntil: Number(parsed.snoozeUntil) || 0,
    };
  } catch {
    return fresh;
  }
}

export function writeTime(userId: string, state: TimeState) {
  localStorage.setItem(`epy-time:${userId}`, JSON.stringify(state));
}

export function formatSpent(seconds: number) {
  const min = Math.floor(seconds / 60);
  if (min < 1) return "Under a minute";
  if (min < 60) return `${min} min`;
  const hours = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function TimeKeeper({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [spent, setSpent] = useState("Under a minute");

  useEffect(() => {
    const check = (add: number) => {
      const state = readTime(userId);
      if (add && document.visibilityState === "visible") state.seconds += add;
      writeTime(userId, state);
      setSpent(formatSpent(state.seconds));
      const over = state.limitMin > 0 && state.seconds >= state.limitMin * 60 && Date.now() > state.snoozeUntil;
      setOpen(over);
    };
    check(0);
    const id = window.setInterval(() => check(15), 15000);
    return () => window.clearInterval(id);
  }, [userId]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-ink/50 p-4 sm:place-items-center">
      <div className="w-full max-w-sm rounded-3xl bg-card p-5 ring-1 ring-line">
        <p className="kicker">Time</p>
        <h2 className="mt-1 font-display text-3xl">That's today's time.</h2>
        <p className="mt-2 text-sm text-muted">You've been in the grove for {spent}. The day can wait. Nothing here is an ad, and nothing is lost if you step away.</p>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const state = readTime(userId);
              state.snoozeUntil = Date.now() + 15 * 60 * 1000;
              writeTime(userId, state);
              setOpen(false);
            }}
          >
            Remind me in 15 minutes
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              const state = readTime(userId);
              const end = new Date();
              end.setHours(23, 59, 59, 999);
              state.snoozeUntil = end.getTime();
              writeTime(userId, state);
              setOpen(false);
            }}
          >
            Keep going today
          </button>
        </div>
      </div>
    </div>
  );
}
