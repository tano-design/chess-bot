// TANOMATE 4 Player online. Vercel function + the same Redis database as the wins counter.
// Turn-based, so the page polls for changes every second or two instead of holding a live connection.
//   POST /api/4p?a=create  body { ffa, token }  -> { id }   (the creator's token becomes the table's host)
//   GET  /api/4p?id=..&token=..&v=N&pv=..      -> full state, or { same: true } if nothing changed
//   POST /api/4p?a=claim|leave|ready|open|rules|swap|bot|level|boot|move|resign|rematch|lobby|kick|draw|vote  body { id, token, seat | on | from, to }
// Every move is checked with public/chess/four-rules.js, the same rules file the page uses.
//
// A table goes: lobby (pick a color) -> ready check (all four tap Ready) -> 3s countdown -> play -> over
// -> rematch vote (all four tap Rematch) -> new game, new random first player. (flow agreed with tano 2026-12-17)
// The table logic lives in lib/four-table.js, shared with the Cloudflare Worker version (worker-4p/, live push over WebSocket).
import { createClient } from "redis";
import { TTL_S, newId, norm, makeTable, seatOf, stale, touch, act, view, presenceKey, flagAt, comingBack } from "../lib/four-table.js";
const key = (id) => `tanomate:4p:${id}`;

let client;
async function redis() {
  if (client && client.isOpen) return client;
  const url = process.env.REDIS_URL || process.env.KV_URL;
  if (!url) throw new Error("No REDIS_URL set");
  client = createClient({ url, socket: { connectTimeout: 4000 } });
  client.on("error", () => {});
  await client.connect();
  return client;
}

// read-modify-write with optimistic locking, so two players acting at once can't overwrite each other
async function update(r, id, fn) {
  for (let i = 0; i < 5; i++) {
    const out = await r.executeIsolated(async (c) => {
      await c.watch(key(id));
      const raw = await c.get(key(id));
      if (!raw) { await c.unwatch(); return { error: "This table has closed. Start a new one.", status: 404 }; }
      const g = norm(JSON.parse(raw));
      const res = fn(g);
      if (res && res.error) { await c.unwatch(); return res; }
      g.v++;
      const ok = await c.multi().set(key(id), JSON.stringify(g), { EX: TTL_S }).exec();
      return ok ? { g } : null;   // null = someone else wrote first, try again
    });
    if (out) return out;
  }
  return { error: "Busy, try again.", status: 409 };
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const q = req.query || {};
  let body = req.body || {};
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  try {
    const r = await redis();
    const token = String(q.token || body.token || "").slice(0, 64);
    if (req.method === "POST" && q.a === "create") {
      let id; for (let i = 0; i < 5; i++) { id = newId(); if (!(await r.exists(key(id)))) break; }
      const g = makeTable(id, token, body.ffa, body.tc, body.theme);
      await r.set(key(id), JSON.stringify(g), { EX: TTL_S });
      return res.status(200).json({ id });
    }
    const id = String(q.id || body.id || "");
    if (!/^[a-z0-9]{8}$/.test(id)) return res.status(400).json({ error: "Bad table link." });

    if (req.method === "GET") {
      const raw = await r.get(key(id));
      if (!raw) return res.status(404).json({ error: "This table has closed. Start a new one." });
      let g = norm(JSON.parse(raw));
      const now = Date.now(), you = seatOf(g, token);
      const note = you && now - (g.seen[you] || 0) > 4000;   // note that this player is here (at most every 4s, to keep writes low)
      const drop = stale(g, now).filter((s) => s !== you);
      const expired = !!(g.kick && now >= g.kick.end);
      const fa = flagAt(g), flagged = !!(fa && now >= fa);   // someone ran out of time
      if (note || drop.length || expired || flagged || comingBack(g, token)) {
        const out = await update(r, id, (x) => { if (!touch(x, token, Date.now())) x.v--; });   // presence alone doesn't count as a change...
        if (out.g) g = out.g;
      }
      const v = Number(q.v || 0);
      const vw = view(g, token);
      vw.pv = presenceKey(vw);                                                   // ...but who is here is sent along
      if (v === g.v && q.pv === vw.pv && !vw.startIn && !vw.kick && !vw.kickRes) return res.status(200).json({ same: true });
      return res.status(200).json(vw);
    }

    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
    if (token.length < 16) return res.status(400).json({ error: "Bad token." });
    const out = await update(r, id, (g) => act(g, q.a, body, token, Date.now()));
    if (out.error) return res.status(out.status || 400).json({ error: out.error });
    const vw = view(out.g, token); vw.pv = presenceKey(vw);
    return res.status(200).json(vw);
  } catch (e) {
    return res.status(503).json({ error: "Game server unavailable." });
  }
}
