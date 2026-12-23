import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const root = path.resolve(import.meta.dirname, "../../../migrations");

async function database() {
  const pg = new PGlite();
  await pg.waitReady;
  const names = (await readdir(root)).filter((name) => name.endsWith(".sql")).sort();
  for (const name of names) {
    await pg.exec(await readFile(path.join(root, name), "utf8"));
  }
  await pg.query(`insert into "user" (id, name, email, "emailVerified") values ($1, $2, $3, true), ($4, $5, $6, true)`, [
    "ada",
    "Ada",
    "ada@example.com",
    "bee",
    "Bee",
    "bee@example.com",
  ]);
  await pg.query(
    `insert into profiles (user_id, username, display_name) values ($1, $2, $3), ($4, $5, $6)`,
    ["ada", "ada", "Ada", "bee", "bee", "Bee"],
  );
  await pg.query(`insert into conversations (id) values ('grove')`);
  await pg.query(
    `insert into conversation_members (conversation_id, user_id) values ('grove', 'ada'), ('grove', 'bee')`,
  );
  return pg;
}

test("a message is stored, delivered, and read back in order", async () => {
  const pg = await database();
  await pg.query(`insert into messages (id, conversation_id, sender_id, body) values ('m1', 'grove', 'ada', 'first')`);
  await pg.query(
    `insert into messages (id, conversation_id, sender_id, body, reply_to, attachment_url, attachment_kind, attachment_name)
     values ('m2', 'grove', 'bee', 'second', 'm1', 'data:audio/webm;base64,abc', 'audio', 'Voice note')`,
  );
  await pg.query(`update messages set delivered_at = now() where id = 'm2' and sender_id <> 'ada' and delivered_at is null`);
  const rows = await pg.query<{ id: string; body: string; reply_body: string | null; attachment_kind: string; delivered_at: string | null }>(
    `select m.id, m.body, r.body as reply_body, m.attachment_kind, m.delivered_at::text as delivered_at
     from messages m left join messages r on r.id = m.reply_to
     where m.conversation_id = $1
     order by m.created_at asc`,
    ["grove"],
  );
  assert.deepEqual(
    rows.rows.map((row) => row.id),
    ["m1", "m2"],
  );
  assert.equal(rows.rows[1]?.reply_body, "first");
  assert.equal(rows.rows[1]?.attachment_kind, "audio");
  assert.ok(rows.rows[1]?.delivered_at);
  await pg.close();
});

test("older messages stay behind the page boundary", async () => {
  const pg = await database();
  for (let index = 0; index < 42; index += 1) {
    await pg.query(`insert into messages (id, conversation_id, sender_id, body, created_at) values ($1, 'grove', 'ada', $2, $3)`, [
      `m${index}`,
      `note ${index}`,
      new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    ]);
  }
  const page = await pg.query<{ id: string }>(
    `select id from (
       select id, created_at from messages
       where conversation_id = $1 and ($2::text is null or created_at < $2::timestamptz)
       order by created_at desc
       limit 40
     ) newest order by created_at asc`,
    ["grove", null],
  );
  assert.equal(page.rows.length, 40);
  assert.equal(page.rows[0]?.id, "m2");
  const older = await pg.query<{ id: string }>(
    `select id from messages where conversation_id = $1 and created_at < $2::timestamptz order by created_at asc`,
    ["grove", "2026-01-01T00:02:00.000Z"],
  );
  assert.deepEqual(older.rows.map((row) => row.id), ["m0", "m1"]);
  await pg.close();
});

test("a reaction can be added and removed", async () => {
  const pg = await database();
  await pg.query(`insert into messages (id, conversation_id, sender_id, body) values ('m1', 'grove', 'ada', 'hello')`);
  await pg.query(`insert into message_reactions (message_id, user_id, emoji) values ('m1', 'bee', '❤️')`);
  const added = await pg.query<{ emoji: string }>(`select emoji from message_reactions where message_id = any($1::text[])`, [["m1"]]);
  assert.equal(added.rows[0]?.emoji, "❤️");
  await pg.query(`delete from message_reactions where message_id = 'm1' and user_id = 'bee' and emoji = '❤️'`);
  const gone = await pg.query(`select emoji from message_reactions where message_id = 'm1'`);
  assert.equal(gone.rows.length, 0);
  await pg.close();
});

test("an audio or video call is stored only as ringing, answered, or ended", async () => {
  const pg = await database();
  await pg.query(
    `insert into calls (id, conversation_id, caller_id, kind, offer) values ('call-1', 'grove', 'ada', 'video', 'offer-sdp')`,
  );
  const ringing = await pg.query<{ status: string; answer: string }>(`select status, answer from calls where id = 'call-1'`);
  assert.equal(ringing.rows[0]?.status, "ringing");
  assert.equal(ringing.rows[0]?.answer, "");
  await pg.query(`update calls set answer = 'answer-sdp', status = 'active', started_at = now() where id = 'call-1' and status = 'ringing'`);
  await pg.query(`insert into call_candidates (id, call_id, sender_id, candidate) values ('ice-1', 'call-1', 'bee', '{"candidate":"1"}')`);
  const live = await pg.query<{ status: string; answer: string }>(`select status, answer from calls where id = 'call-1'`);
  const ice = await pg.query(`select candidate from call_candidates where call_id = 'call-1'`);
  assert.equal(live.rows[0]?.status, "active");
  assert.equal(live.rows[0]?.answer, "answer-sdp");
  assert.equal(ice.rows.length, 1);
  await pg.query(`update calls set status = 'ended', ended_at = now() where id = 'call-1' and status <> 'ended'`);
  const ended = await pg.query<{ status: string }>(`select status from calls where id = 'call-1'`);
  assert.equal(ended.rows[0]?.status, "ended");
  await pg.close();
});
