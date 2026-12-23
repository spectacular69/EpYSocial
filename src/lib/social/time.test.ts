import assert from "node:assert/strict";
import test from "node:test";
import {
  clockMinutes,
  dayTotal,
  formatSpent,
  inSleep,
  localDay,
  recentDays,
  sectionOf,
  sectionSums,
  shiftDay,
  sleepEndsAt,
  sumDays,
  type TimeDay,
} from "./time.ts";

test("local day follows the device calendar, not UTC", () => {
  assert.equal(localDay(new Date(2026, 0, 1, 0, 30)), "2026-01-01");
  assert.equal(localDay(new Date(2026, 11, 31, 23, 45)), "2026-12-31");
});

test("sleep window can cross midnight", () => {
  const start = clockMinutes("22:00");
  const end = clockMinutes("07:00");
  assert.equal(start, 22 * 60);
  assert.ok(start != null && end != null);
  assert.equal(inSleep(23 * 60 + 30, start, end), true);
  assert.equal(inSleep(2 * 60, start, end), true);
  assert.equal(inSleep(12 * 60, start, end), false);
  assert.equal(inSleep(7 * 60, start, end), false);
});

test("same-day quiet hours stay inside the clock", () => {
  assert.equal(inSleep(13 * 60 + 30, 13 * 60, 14 * 60), true);
  assert.equal(inSleep(14 * 60, 13 * 60, 14 * 60), false);
  assert.equal(clockMinutes("24:00"), null);
});

test("sections follow the open page", () => {
  assert.equal(sectionOf("/"), "feed");
  assert.equal(sectionOf("/p/abc"), "feed");
  assert.equal(sectionOf("/reels"), "reels");
  assert.equal(sectionOf("/messages/1"), "messages");
  assert.equal(sectionOf("/explore"), "explore");
  assert.equal(sectionOf("/groups/grove"), "communities");
  assert.equal(sectionOf("/time"), "other");
});

test("ranges and comparisons use recorded days only", () => {
  const days: TimeDay[] = [
    { day: "2026-12-21", feed: 60, reels: 0, messages: 0, explore: 0, communities: 0, other: 0 },
    { day: "2026-12-22", feed: 30, reels: 90, messages: 15, explore: 0, communities: 0, other: 0 },
  ];
  assert.equal(dayTotal(days[1]), 135);
  assert.equal(shiftDay("2026-12-22", -1), "2026-12-21");
  assert.deepEqual(recentDays("2026-12-22", 2), ["2026-12-21", "2026-12-22"]);
  assert.equal(sumDays(days, ["2026-12-22"]), 135);
  assert.equal(sectionSums(days).reels, 90);
  assert.equal(formatSpent(0), "0 min");
  assert.equal(formatSpent(135), "2 min");
});

test("sleep reminder ends at the next local wake time", () => {
  const night = new Date(2026, 11, 22, 23, 0, 0);
  const wake = new Date(sleepEndsAt(night, "07:00"));
  assert.equal(wake.getDate(), 23);
  assert.equal(wake.getHours(), 7);
  const morning = new Date(2026, 11, 23, 6, 0, 0);
  const soon = new Date(sleepEndsAt(morning, "07:00"));
  assert.equal(soon.getDate(), 23);
  assert.equal(soon.getHours(), 7);
});
