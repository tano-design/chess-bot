// TANOMATE 4 Player online (Teams). Vercel function + the same Redis database as the wins counter.
// Turn-based, so the page polls for changes every second or two instead of holding a live connection.
//   POST /api/4p?a=create  body { ffa }       -> { id }   (ffa: free for all instead of teams)
//   GET  /api/4p?id=..&token=..&v=N           -> full state, or { same: true } if nothing changed since version N
//   POST /api/4p?a=claim|move|resign|rematch  body { id, token, seat | from, to }
// Every move is checked with public/chess/four-rules.js, the same rules file the page uses.
// (A Cloudflare Worker version of this server is kept in worker-4p/ in case we move to realtime later.)
import { createClient } from "redis";
import "../public/chess/four-rules.js";
const R = globalThis.FourRules;

const TTL_S = 7 * 24 * 3600;      // a game with no activity for 7 days is deleted
const ONLINE_MS = 12000;          // a seat counts as connected if that player polled in the last 12s
const key = (id) => `tanomate:4p:${id}`;
const newId = () => { const a = "abcdefghjkmnpqrstuvwxyz23456789"; let s = ""; for (let i = 0; i < 8; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };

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

function replay(g) {
  let st = R.initial(!!g.ffa);
  for (const mv of g.moves) {
    if (mv.resign) { if (st.over) break; st = R.resign(st, mv.resign); continue; }
    const m = R.legal(st, mv.from[0], mv.from[1]).find((x) => x.to[0] === mv.to[0] && x.to[1] === mv.to[1]); if (!m) break; st = R.move(st, m); }
  if (g.over && !st.over) st.over = g.over;
  return st;
}
function view(g, token) {
  const you = R.SEATS.find((s) => g.seats[s] && g.seats[s].token === token) || null;
  const now = Date.now(), seats = {};
  for (const s of R.SEATS) seats[s] = g.seats[s] ? { taken: true, online: s === you || now - (g.seen[s] || 0) < ONLINE_MS } : { taken: false };
  const st = replay(g);
  return { id: g.id, v: g.v, ffa: !!g.ffa, you, seats, moves: g.moves, turn: st.turn, out: st.out,
    over: st.over ? { result: st.over.result, loser: st.over.loser || null, winner: st.over.winner || null, winners: st.over.winners || null } : null };
}

// read-modify-write with optimistic locking, so two players acting at once can't overwrite each other
async function update(r, id, fn) {
  for (let i = 0; i < 5; i++) {
    const out = await r.executeIsolated(async (c) => {
      await c.watch(key(id));
      const raw = await c.get(key(id));
      if (!raw) { await c.unwatch(); return { error: "This game has expired or doesn't exist.", status: 404 }; }
      const g = JSON.parse(raw);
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
    if (req.method === "POST" && q.a === "create") {
      let id; for (let i = 0; i < 5; i++) { id = newId(); if (!(await r.exists(key(id)))) break; }
      await r.set(key(id), JSON.stringify({ id, v: 1, ffa: !!body.ffa, moves: [], seats: {}, seen: {}, over: null, created: Date.now() }), { EX: TTL_S });
      return res.status(200).json({ id });
    }
    const id = String(q.id || body.id || "");
    const token = String(q.token || body.token || "").slice(0, 64);
    if (!/^[a-z0-9]{8}$/.test(id)) return res.status(400).json({ error: "Bad game id." });

    if (req.method === "GET") {
      const raw = await r.get(key(id));
      if (!raw) return res.status(404).json({ error: "This game has expired or doesn't exist." });
      let g = JSON.parse(raw);
      const you = R.SEATS.find((s) => g.seats[s] && g.seats[s].token === token);
      if (you && Date.now() - (g.seen[you] || 0) > 4000) {   // note that this player is here (at most every 4s, to keep writes low)
        const out = await update(r, id, (x) => { x.seen[you] = Date.now(); x.v--; });   // presence doesn't count as a change...
        if (out.g) g = out.g;
      }
      const v = Number(q.v || 0);
      const vw = view(g, token);
      vw.pv = presenceKey(vw);                                                   // ...but who is online is sent along
      if (v === g.v && q.pv === vw.pv) return res.status(200).json({ same: true });
      return res.status(200).json(vw);
    }

    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
    if (token.length < 16) return res.status(400).json({ error: "Bad token." });
    const a = q.a;
    const out = await update(r, id, (g) => {
      const mine = R.SEATS.find((s) => g.seats[s] && g.seats[s].token === token);
      if (a === "claim") {
        const s = body.seat;
        if (!R.SEATS.includes(s)) return { error: "No such seat.", status: 400 };
        if (mine) return { error: "You already have a seat.", status: 409 };
        if (g.seats[s]) return { error: "That seat was just taken.", status: 409 };
        g.seats[s] = { token }; g.seen[s] = Date.now(); return;
      }
      if (!mine) return { error: "Take a seat first.", status: 403 };
      g.seen[mine] = Date.now();
      const st = replay(g);
      if (a === "move") {
        if (st.over) return { error: "The game is over.", status: 409 };
        if (R.SEATS.some((s) => !g.seats[s])) return { error: "Waiting for all four players.", status: 409 };
        if (st.turn !== mine) return { error: "Not your turn.", status: 409 };
        const from = body.from, to = body.to;
        if (!Array.isArray(from) || !Array.isArray(to)) return { error: "Bad move.", status: 400 };
        const m = R.legal(st, from[0], from[1]).find((x) => x.to[0] === to[0] && x.to[1] === to[1]);
        if (!m) return { error: "Illegal move.", status: 409 };
        g.moves.push({ from: m.from, to: m.to }); return;
      }
      if (a === "resign") {
        if (st.over) return { error: "The game is over.", status: 409 };
        if (st.out[mine]) return { error: "You're already out.", status: 409 };
        g.moves.push({ resign: mine }); return;
      }
      if (a === "rematch") { if (!st.over) return { error: "Finish this game first.", status: 409 }; g.moves = []; g.over = null; return; }
      return { error: "Unknown action.", status: 400 };
    });
    if (out.error) return res.status(out.status || 400).json({ error: out.error });
    const vw = view(out.g, token); vw.pv = presenceKey(vw);
    return res.status(200).json(vw);
  } catch (e) {
    return res.status(503).json({ error: "Game server unavailable." });
  }
}
function presenceKey(vw) { return R.SEATS.map((s) => (vw.seats[s].taken ? (vw.seats[s].online ? "1" : "0") : "-")).join(""); }
