export const SECTIONS = ["feed", "reels", "messages", "explore", "communities", "other"] as const;
export type TimeSection = (typeof SECTIONS)[number];

export type TimePrefs = {
  limitMin: number;
  breakEveryMin: number;
  breakForMin: number;
  sleepOn: boolean;
  sleepStart: string;
  sleepEnd: string;
};

export type TimeDay = {
  day: string;
  feed: number;
  reels: number;
  messages: number;
  explore: number;
  communities: number;
  other: number;
};

export function localDay(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function localZone(date = new Date()) {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "local";
}

export function sectionOf(path: string): TimeSection {
  if (path.startsWith("/reels")) return "reels";
  if (path.startsWith("/messages")) return "messages";
  if (path.startsWith("/explore")) return "explore";
  if (path.startsWith("/groups")) return "communities";
  if (path === "/" || path.startsWith("/p/")) return "feed";
  return "other";
}

export function clockMinutes(value: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

export function inSleep(nowMin: number, startMin: number, endMin: number) {
  if (startMin === endMin) return false;
  if (startMin < endMin) return nowMin >= startMin && nowMin < endMin;
  return nowMin >= startMin || nowMin < endMin;
}

export function dayTotal(day: TimeDay) {
  return day.feed + day.reels + day.messages + day.explore + day.communities + day.other;
}

export function shiftDay(day: string, delta: number) {
  const [year, month, date] = day.split("-").map(Number);
  const next = new Date(year, (month || 1) - 1, date || 1);
  next.setDate(next.getDate() + delta);
  return localDay(next);
}

export function recentDays(today: string, count: number) {
  return Array.from({ length: count }, (_, index) => shiftDay(today, index - (count - 1)));
}

export function sumDays(days: TimeDay[], keys: string[]) {
  const wanted = new Set(keys);
  return days.filter((day) => wanted.has(day.day)).reduce((sum, day) => sum + dayTotal(day), 0);
}

export function sectionSums(days: TimeDay[]) {
  return days.reduce(
    (sum, day) => ({
      feed: sum.feed + day.feed,
      reels: sum.reels + day.reels,
      messages: sum.messages + day.messages,
      explore: sum.explore + day.explore,
      communities: sum.communities + day.communities,
      other: sum.other + day.other,
    }),
    { feed: 0, reels: 0, messages: 0, explore: 0, communities: 0, other: 0 },
  );
}

export function clampMinutes(value: number, max: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.round(value)));
}

export function formatSpent(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 1) return "0 min";
  if (safe < 60) return "Under a minute";
  const min = Math.floor(safe / 60);
  if (min < 60) return `${min} min`;
  const hours = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function sleepEndsAt(now: Date, end: string) {
  const endMin = clockMinutes(end);
  if (endMin == null) return now.getTime() + 60 * 60 * 1000;
  const endDate = new Date(now);
  endDate.setHours(Math.floor(endMin / 60), endMin % 60, 0, 0);
  if (endDate.getTime() <= now.getTime()) endDate.setDate(endDate.getDate() + 1);
  return endDate.getTime();
}
