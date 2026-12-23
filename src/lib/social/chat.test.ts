import assert from "node:assert/strict";
import test from "node:test";
import { dayKey, dayLabel, isActive, isTyping, kindOfFile, receiptOf, restoredScrollTop, shouldFollowTail } from "./chat.ts";

test("receipts follow real delivery, never a guessed state", () => {
  assert.equal(receiptOf({ mine: false, createdAt: "2026-12-22T10:00:00Z" }), null);
  assert.equal(receiptOf({ mine: true, pending: "sending", createdAt: "2026-12-22T10:00:00Z" }), "sending");
  assert.equal(receiptOf({ mine: true, pending: "failed", createdAt: "2026-12-22T10:00:00Z" }), "failed");
  assert.equal(receiptOf({ mine: true, createdAt: "2026-12-22T10:00:00Z" }), "sent");
  assert.equal(receiptOf({ mine: true, createdAt: "2026-12-22T10:00:00Z", deliveredAt: "2026-12-22T10:00:02Z" }), "delivered");
  assert.equal(
    receiptOf({
      mine: true,
      createdAt: "2026-12-22T10:00:00Z",
      deliveredAt: "2026-12-22T10:00:02Z",
      peerReadAt: "2026-12-22T10:00:05Z",
    }),
    "read",
  );
});

test("presence and typing expire", () => {
  const now = Date.parse("2026-12-22T10:00:30Z");
  assert.equal(isActive("2026-12-22T10:00:00Z", now), true);
  assert.equal(isActive("2026-12-22T09:00:00Z", now), false);
  assert.equal(isActive(null, now), false);
  assert.equal(isTyping("2026-12-22T10:00:28Z", now), true);
  assert.equal(isTyping("2026-12-22T10:00:00Z", now), false);
});

test("older messages keep the reader in place", () => {
  assert.equal(shouldFollowTail(10), true);
  assert.equal(shouldFollowTail(400), false);
  assert.equal(restoredScrollTop(120, 400, 700), 420);
});

test("date separators use the device calendar", () => {
  const now = new Date(2026, 11, 22, 15, 0, 0);
  const today = new Date(2026, 11, 22, 9, 0, 0).toISOString();
  const yesterday = new Date(2026, 11, 21, 9, 0, 0).toISOString();
  assert.equal(dayLabel(today, now), "Today");
  assert.equal(dayLabel(yesterday, now), "Yesterday");
  assert.notEqual(dayKey(today), dayKey(yesterday));
  assert.equal(kindOfFile("image/jpeg"), "image");
  assert.equal(kindOfFile("audio/webm"), "audio");
  assert.equal(kindOfFile("application/pdf"), "file");
});
