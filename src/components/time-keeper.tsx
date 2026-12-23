import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { messageOf } from "@/components/brand";
import { getTimeReport, recordTime, saveTimePrefs } from "@/lib/social/server";
import {
  dayTotal,
  formatSpent,
  inSleep,
  localDay,
  sectionOf,
  sleepEndsAt,
  type TimePrefs,
} from "@/lib/social/time";

type Nudge = {
  day: string;
  limitSnoozeUntil: number;
  breakSnoozeUntil: number;
  sleepSnoozeUntil: number;
  breakSeconds: number;
};

function readNudge(userId: string): Nudge {
  const fresh: Nudge = { day: localDay(), limitSnoozeUntil: 0, breakSnoozeUntil: 0, sleepSnoozeUntil: 0, breakSeconds: 0 };
  try {
    const parsed = JSON.parse(sessionStorage.getItem(`epy-nudge:${userId}`) || "") as Nudge;
    if (parsed.day !== fresh.day) return fresh;
    return { ...fresh, ...parsed, day: fresh.day };
  } catch {
    return fresh;
  }
}

function writeNudge(userId: string, nudge: Nudge) {
  sessionStorage.setItem(`epy-nudge:${userId}`, JSON.stringify(nudge));
}

export function TimeKeeper({ userId, path }: { userId: string; path: string }) {
  const qc = useQueryClient();
  const report = useQuery({ queryKey: ["time"], queryFn: () => getTimeReport(), refetchInterval: 60000 });
  const counted = useRef({ day: "", seconds: 0 });
  const [prompt, setPrompt] = useState<"limit" | "break" | "sleep" | null>(null);
  const [spent, setSpent] = useState("0 min");
  const prefs = report.data?.prefs;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(() => {
    const today = localDay();
    const row = report.data?.days.find((day) => day.day === today);
    const server = row ? dayTotal(row) : 0;
    if (counted.current.day !== today || server > counted.current.seconds) {
      counted.current = { day: today, seconds: server };
      setSpent(formatSpent(server));
    }
    setPrompt(due(prefs, counted.current.seconds || server, readNudge(userId)));
  }, [report.data, prefs, userId]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      const today = localDay();
      if (counted.current.day !== today) counted.current = { day: today, seconds: 0 };
      counted.current.seconds += 15;
      const nudge = readNudge(userId);
      nudge.breakSeconds += 15;
      writeNudge(userId, nudge);
      setSpent(formatSpent(counted.current.seconds));
      const current = prefsRef.current;
      setPrompt(due(current, counted.current.seconds, nudge));
      void recordTime({ data: { day: today, section: sectionOf(path), seconds: 15 } })
        .then(() => qc.invalidateQueries({ queryKey: ["time"] }))
        .catch(() => undefined);
    };
    const id = window.setInterval(tick, 15000);
    return () => window.clearInterval(id);
  }, [path, qc, userId]);

  if (!prompt || !prefs) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-end bg-ink/50 p-4 sm:place-items-center">
      <div className="w-full max-w-sm rounded-3xl bg-card p-5 ring-1 ring-line">
        <p className="kicker">Time</p>
        {prompt === "limit" ? (
          <>
            <h2 className="mt-1 font-display text-3xl">That's today's limit.</h2>
            <p className="mt-2 text-sm text-muted">You've been in £pY Social for {spent}. Nothing is locked. You can stay, or step away.</p>
          </>
        ) : null}
        {prompt === "break" ? (
          <>
            <h2 className="mt-1 font-display text-3xl">A short break.</h2>
            <p className="mt-2 text-sm text-muted">You asked for a pause every {prefs.breakEveryMin} minutes. Rest about {prefs.breakForMin} minutes, then come back if you want.</p>
          </>
        ) : null}
        {prompt === "sleep" ? (
          <>
            <h2 className="mt-1 font-display text-3xl">It's quiet hours.</h2>
            <p className="mt-2 text-sm text-muted">Your sleep window is {prefs.sleepStart} to {prefs.sleepEnd}, on this device's clock.</p>
          </>
        ) : null}
        <div className="mt-4 flex flex-col gap-2">
          <button type="button" className="btn btn-primary" onClick={() => snooze(userId, prompt, prefs, setPrompt)}>
            {prompt === "break" ? `Snooze ${prefs.breakForMin} min` : prompt === "sleep" ? "Remind me at wake time" : "Remind me in 15 minutes"}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              const nudge = readNudge(userId);
              if (prompt === "limit") {
                const end = new Date();
                end.setHours(23, 59, 59, 999);
                nudge.limitSnoozeUntil = end.getTime();
              } else if (prompt === "break") {
                nudge.breakSnoozeUntil = Date.now() + 10 * 60 * 1000;
                nudge.breakSeconds = 0;
              } else {
                nudge.sleepSnoozeUntil = Date.now() + 30 * 60 * 1000;
              }
              writeNudge(userId, nudge);
              setPrompt(null);
            }}
          >
            {prompt === "limit" ? "Keep going today" : "Not now"}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              const next = { ...prefs };
              if (prompt === "limit") next.limitMin = 0;
              if (prompt === "break") next.breakEveryMin = 0;
              if (prompt === "sleep") next.sleepOn = false;
              void saveTimePrefs({ data: next })
                .then(() => {
                  toast.success("Reminder turned off");
                  setPrompt(null);
                  return qc.invalidateQueries({ queryKey: ["time"] });
                })
                .catch((error: unknown) => toast.error(messageOf(error)));
            }}
          >
            Turn this reminder off
          </button>
        </div>
      </div>
    </div>
  );
}

function due(prefs: TimePrefs | undefined, seconds: number, nudge: Nudge) {
  if (!prefs) return null;
  const now = new Date();
  const minute = now.getHours() * 60 + now.getMinutes();
  const start = prefs.sleepStart;
  const end = prefs.sleepEnd;
  const startMin = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
  const endMin = Number(end.slice(0, 2)) * 60 + Number(end.slice(3, 5));
  if (prefs.sleepOn && inSleep(minute, startMin, endMin) && Date.now() > nudge.sleepSnoozeUntil) return "sleep";
  if (prefs.limitMin > 0 && seconds >= prefs.limitMin * 60 && Date.now() > nudge.limitSnoozeUntil) return "limit";
  if (prefs.breakEveryMin > 0 && nudge.breakSeconds >= prefs.breakEveryMin * 60 && Date.now() > nudge.breakSnoozeUntil) return "break";
  return null;
}

function snooze(
  userId: string,
  prompt: "limit" | "break" | "sleep",
  prefs: TimePrefs,
  close: (value: null) => void,
) {
  const nudge = readNudge(userId);
  const now = Date.now();
  if (prompt === "limit") nudge.limitSnoozeUntil = now + 15 * 60 * 1000;
  if (prompt === "break") {
    nudge.breakSnoozeUntil = now + prefs.breakForMin * 60 * 1000;
    nudge.breakSeconds = 0;
  }
  if (prompt === "sleep") nudge.sleepSnoozeUntil = sleepEndsAt(new Date(), prefs.sleepEnd);
  writeNudge(userId, nudge);
  close(null);
}
