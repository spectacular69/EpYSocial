import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { messageOf } from "@/components/brand";
import { getTimeReport, saveTimePrefs } from "@/lib/social/server";
import {
  dayTotal,
  formatSpent,
  localDay,
  localZone,
  recentDays,
  sectionSums,
  sumDays,
  type TimeDay,
  type TimePrefs,
} from "@/lib/social/time";

export const Route = createFileRoute("/_app/time")({ component: TimePage });

const LIMITS = [15, 30, 45, 60, 90, 120, 180, 240];
const BREAKS = [20, 30, 45, 60];
const LABELS = [
  ["feed", "Feed"],
  ["reels", "Reels"],
  ["messages", "Messenger"],
  ["explore", "Explore"],
  ["communities", "Communities"],
  ["other", "Elsewhere"],
] as const;

function TimePage() {
  const qc = useQueryClient();
  const report = useQuery({ queryKey: ["time"], queryFn: () => getTimeReport() });
  const [span, setSpan] = useState<"today" | "week" | "month">("week");
  const today = localDay();
  const days = report.data?.days ?? [];
  const prefs = report.data?.prefs;
  const keys = span === "today"
    ? [today]
    : span === "week"
      ? recentDays(today, 7)
      : days.map((day) => day.day).filter((day) => day.startsWith(today.slice(0, 7)));
  const chosen = days.filter((day) => keys.includes(day.day));
  const sections = sectionSums(chosen);
  const total = Object.values(sections).reduce((sum, value) => sum + value, 0);
  const week = recentDays(today, 7);
  const previous = recentDays(shiftSafe(today), 7);
  const chartDays = (span === "month" ? days.filter((day) => day.day.startsWith(today.slice(0, 7))) : days.filter((day) => week.includes(day.day)));
  const peak = Math.max(1, ...chartDays.map(dayTotal), ...week.map((day) => dayTotal(findDay(days, day))));
  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 py-5">
      <div>
        <p className="kicker">Your time</p>
        <h1 className="font-display text-4xl">Time</h1>
        <p className="mt-1 text-sm text-muted">Counted only while £pY Social is open on this device. The clock is {localZone()}.</p>
      </div>
      <div className="flex gap-2">
        {(["today", "week", "month"] as const).map((item) => (
          <button key={item} type="button" className={`btn capitalize ${span === item ? "btn-moss" : "btn-ghost"}`} onClick={() => setSpan(item)}>
            {item === "week" ? "7 days" : item === "month" ? "This month" : "Today"}
          </button>
        ))}
      </div>
      <section className="grove p-4">
        <p className="text-sm text-muted">{span === "today" ? "Today" : span === "week" ? "Last 7 days" : "This month"}</p>
        <p className="font-display text-4xl">{formatSpent(total)}</p>
        <p className="mt-2 text-sm text-muted">This week {formatSpent(sumDays(days, week))} · previous week {formatSpent(sumDays(days, previous))}</p>
      </section>
      <section className="space-y-2">
        {LABELS.map(([key, label]) => (
          <Bar key={key} label={label} seconds={sections[key]} max={Math.max(total, 1)} />
        ))}
      </section>
      <section className="grove space-y-2 p-4">
        <h2 className="font-semibold">{span === "month" ? "Days this month" : "Each day"}</h2>
        {(span === "week" ? week : chartDays.map((day) => day.day).sort()).map((day) => (
          <Bar key={day} label={day.slice(5)} seconds={dayTotal(findDay(days, day))} max={peak} />
        ))}
        {span === "today" ? <Bar label={today.slice(5)} seconds={dayTotal(findDay(days, today))} max={peak} /> : null}
      </section>
      {prefs ? <PrefsForm key={`${prefs.limitMin}-${prefs.breakEveryMin}-${prefs.sleepOn}-${prefs.sleepStart}-${prefs.sleepEnd}`} prefs={prefs} onSaved={() => qc.invalidateQueries({ queryKey: ["time"] })} /> : null}
      {report.isLoading ? <p className="text-sm text-muted">Loading your record…</p> : null}
    </div>
  );
}

function shiftSafe(today: string) {
  const [year, month, date] = today.split("-").map(Number);
  const next = new Date(year, (month || 1) - 1, (date || 1) - 7);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
}

function findDay(days: TimeDay[], day: string): TimeDay {
  return days.find((item) => item.day === day) ?? { day, feed: 0, reels: 0, messages: 0, explore: 0, communities: 0, other: 0 };
}

function Bar({ label, seconds, max }: { label: string; seconds: number; max: number }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-2 text-sm">
      <span className="truncate text-muted">{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-moss-soft">
        <span className="block h-full rounded-full bg-moss" style={{ width: `${Math.max(seconds > 0 ? 4 : 0, Math.round((seconds / max) * 100))}%` }} />
      </span>
      <span className="tabular-nums">{formatSpent(seconds)}</span>
    </div>
  );
}

function PrefsForm({ prefs, onSaved }: { prefs: TimePrefs; onSaved: () => void }) {
  const [draft, setDraft] = useState(prefs);
  const [customLimit, setCustomLimit] = useState("");
  const [customBreak, setCustomBreak] = useState("");
  const save = useMutation({
    mutationFn: (next: TimePrefs) => saveTimePrefs({ data: next }),
    onSuccess: () => {
      toast.success("Time settings saved");
      onSaved();
    },
    onError: (error) => toast.error(messageOf(error)),
  });
  return (
    <form className="grove space-y-4 p-4" onSubmit={(event) => { event.preventDefault(); save.mutate(draft); }}>
      <div>
        <h2 className="font-semibold">Daily limit</h2>
        <p className="text-sm text-muted">Any length, or off. You are told when you reach it. You are not locked out.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Choice on={draft.limitMin === 0} onClick={() => setDraft({ ...draft, limitMin: 0 })}>Off</Choice>
          {LIMITS.map((minutes) => (
            <Choice key={minutes} on={draft.limitMin === minutes} onClick={() => setDraft({ ...draft, limitMin: minutes })}>{labelMin(minutes)}</Choice>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input className="field" inputMode="numeric" placeholder="Custom minutes" value={customLimit} onChange={(event) => setCustomLimit(event.target.value)} />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              const minutes = Number(customLimit);
              if (!Number.isFinite(minutes) || minutes < 1) {
                toast.error("Enter the minutes you want.");
                return;
              }
              setDraft({ ...draft, limitMin: Math.round(minutes) });
            }}
          >
            Use
          </button>
        </div>
      </div>
      <div>
        <h2 className="font-semibold">Break reminder</h2>
        <p className="text-sm text-muted">How often to pause while the app is open.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Choice on={draft.breakEveryMin === 0} onClick={() => setDraft({ ...draft, breakEveryMin: 0 })}>Off</Choice>
          {BREAKS.map((minutes) => (
            <Choice key={minutes} on={draft.breakEveryMin === minutes} onClick={() => setDraft({ ...draft, breakEveryMin: minutes })}>{labelMin(minutes)}</Choice>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <input className="field" inputMode="numeric" placeholder="Custom interval" value={customBreak} onChange={(event) => setCustomBreak(event.target.value)} />
          <button type="button" className="btn btn-ghost" onClick={() => setDraft({ ...draft, breakEveryMin: Math.max(1, Math.round(Number(customBreak) || 0)) })}>Use</button>
        </div>
        <label className="mt-2 block text-sm">
          <span className="mb-1 block font-semibold">Break length</span>
          <input className="field" inputMode="numeric" value={draft.breakForMin} onChange={(event) => setDraft({ ...draft, breakForMin: Math.max(1, Math.round(Number(event.target.value) || 1)) })} />
        </label>
      </div>
      <div>
        <h2 className="font-semibold">Sleep</h2>
        <p className="text-sm text-muted">Bedtime and wake time use this phone's clock, including when you travel.</p>
        <label className="mt-2 flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={draft.sleepOn} onChange={(event) => setDraft({ ...draft, sleepOn: event.target.checked })} />
          Quiet hours
        </label>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="text-sm">
            <span className="mb-1 block">Bedtime</span>
            <input className="field" type="time" value={draft.sleepStart} onChange={(event) => setDraft({ ...draft, sleepStart: event.target.value })} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block">Wake</span>
            <input className="field" type="time" value={draft.sleepEnd} onChange={(event) => setDraft({ ...draft, sleepEnd: event.target.value })} />
          </label>
        </div>
      </div>
      <button className="btn btn-primary w-full" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save time settings"}</button>
    </form>
  );
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return <button type="button" className={`btn ${on ? "btn-moss" : "btn-ghost"}`} onClick={onClick}>{children}</button>;
}

function labelMin(minutes: number) {
  if (minutes % 60 !== 0) return `${minutes}m`;
  return `${minutes / 60}h`;
}
