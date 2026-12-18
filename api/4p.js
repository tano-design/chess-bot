// TANOMATE 4 Player online. Vercel function + the same Redis database as the wins counter.
// Turn-based, so the page polls for changes every second or two instead of holding a live connection.
//   POST /api/4p?a=create  body { ffa, token }  -> { id }   (the creator's token becomes the table's host)
//   GET  /api/4p?id=..&token=..&v=N&pv=..      -> full state, or { same: true } if nothing changed
//   POST /api/4p?a=claim|leave|ready|open|rules|swap|move|resign|rematch|kick|vote  body { id, token, seat | on | from, to }
// Every move is checked with public/chess/four-rules.js, the same rules file the page uses.
//
// A table goes: lobby (pick a color) -> ready check (all four tap Ready) -> 3s countdown -> play -> over
// -> rematch vote (all four tap Rematch) -> new game, new random first player. (flow agreed with tano 2026-12-17)
// (A Cloudflare Worker version of an older server is kept in worker-4p/ in case we move to realtime later.)
import { createClient } from "redis";
import "../public/chess/four-rules.js";
const R = globalThis.FourRules;

const TTL_S = 4 * 3600;           // a table with no activity for 4 hours closes (tano, 12-18; was 12h). Moves + open pages keep it alive
const ONLINE_MS = 12000;          // a seat counts as here if that player's page checked in within 12s
const LOBBY_DROP_MS = 30000;      // before the game starts: a seat whose page is gone for 30s opens up again (no "Away" in the lobby)
const OPEN_AFTER_MS = 120000;     // during a game: the host can open a seat that has been away for 2 minutes (or right away if they left)
const COUNTDOWN_MS = 3000;        // 3, 2, 1 once everyone is ready
const KICK_MS = 20000;            // vote to kick: the other 3 players have 20s to all vote yes (tano)
const KICK_SHOW_MS = 2500;        // how long everyone sees KICKED / VOTE FAILED
const LOG_MAX = 6;                // join / leave / ready lines kept for the activity feed
const key = (id) => `tanomate:4p:${id}`;
const newId = () => { const a = "abcdefghjkmnpqrstuvwxyz23456789"; let s = ""; for (let i = 0; i < 8; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };
const randSeat = () => R.SEATS[Math.floor(Math.random() * 4)];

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

// older tables (made before the ready check) get the new fields
function norm(g) {
  g.seen = g.seen || {}; g.ready = g.ready || {}; g.rematch = g.rematch || {}; g.left = g.left || {}; g.log = g.log || [];
  if (g.started === undefined) g.started = g.moves.length > 0 || R.SEATS.every((s) => g.seats[s]);
  if (!g.first) g.first = "S";
  if (!g.call) g.call = R.drawCalls();   // callsigns, kept through rematches
  g.spared = g.spared || {};
  g.banned = g.banned || [];             // tokens of kicked players: they can't come back to this table (tano)
  if (g.creator === undefined) g.creator = g.host || null;   // only the player who made the table gets the invite link             // players a failed kick vote protects for the rest of this game
  return g;
}
function replay(g) {
  let st = R.initial(!!g.ffa, g.first);
  for (const mv of g.moves) {
    if (mv.resign) { if (st.over) break; st = R.resign(st, mv.resign); continue; }   // a kick is stored as a resign (kick: true)
    const m = R.legal(st, mv.from[0], mv.from[1]).find((x) => x.to[0] === mv.to[0] && x.to[1] === mv.to[1]); if (!m) break; st = R.move(st, m); }
  if (g.over && !st.over) st.over = g.over;
  return st;
}
const seatOf = (g, token) => R.SEATS.find((s) => g.seats[s] && g.seats[s].token === token) || null;
const isOnline = (g, s, now) => now - (g.seen[s] || 0) < ONLINE_MS;
const log = (g, s, e) => { g.log.push({ s, e, at: Date.now() }); if (g.log.length > LOG_MAX) g.log = g.log.slice(-LOG_MAX); };
function free(g, s, why) {   // empty a seat; in the lobby that also clears everyone's Ready
  const tok = g.seats[s] && g.seats[s].token;
  delete g.seats[s]; delete g.seen[s]; delete g.left[s]; delete g.rematch[s];
  if (!g.started) g.ready = {};
  if (tok && g.host === tok) { const next = R.SEATS.find((x) => g.seats[x]); g.host = next ? g.seats[next].token : null; }   // host role passes on
  log(g, s, why);
}
// vote to kick (online only, tano 2026-12-18): any player starts it on another player, their own yes counts at once.
// All 3 others must vote yes within 20s. One no, or time running out, cancels it and that player can't be voted on
// again this game. Kicked = their pieces go grey, same as resigning. Moves wait while a vote runs. Votes stay anonymous.
// voters = everyone else still seated (after a kick in free for all, that's the 2 left)
const voters = (g, t) => R.SEATS.filter((s) => s !== t && g.seats[s]);
function kickDone(g, r, now) { g.kickRes = { t: g.kick.t, r, at: now, n: Object.keys(g.kick.yes).length, need: g.kick.need }; if (r !== "kicked") g.spared[g.kick.t] = true; g.kick = null; }
function kickTimeout(g, now) { if (g.kick && now >= g.kick.end) { kickDone(g, "failed", now); return true; } return false; }
const kickNew = (g) => { g.kick = null; g.kickRes = null; g.spared = {}; };
// lobby seats whose page is gone, to free on this request
const stale = (g, now) => (g.started ? [] : R.SEATS.filter((s) => g.seats[s] && now - (g.seen[s] || 0) > LOBBY_DROP_MS));

function view(g, token) {
  const you = seatOf(g, token), now = Date.now(), seats = {};
  const st = replay(g);
  const host = !!token && g.host === token;
  for (const s of R.SEATS) {
    if (!g.seats[s]) { seats[s] = { taken: false }; continue; }
    const on = s === you || isOnline(g, s, now), awayMs = on ? 0 : now - (g.seen[s] || 0);
    seats[s] = { taken: true, online: on, left: !!g.left[s], ready: !!g.ready[s], rematch: !!g.rematch[s],
      canOpen: host && s !== you && (!g.started || st.over || g.left[s] || awayMs >= OPEN_AFTER_MS) };
  }
  const hostSeat = g.host ? R.SEATS.find((s) => g.seats[s] && g.seats[s].token === g.host) || null : null;   // everyone sees who hosts (crown)
  return { id: g.id, v: g.v, ffa: !!g.ffa, call: g.call, you, host, hostSeat, hasHost: !!g.host, seats, moves: g.moves, first: g.first, started: !!g.started,
    startIn: g.started && g.startAt ? Math.max(0, g.startAt - now) : 0, log: g.log.slice(-3), now,
    turn: st.turn, out: st.out,
    banned: !!token && g.banned.includes(token), creator: !!token && g.creator === token,
    kick: g.kick && now < g.kick.end ? { t: g.kick.t, n: Object.keys(g.kick.yes).length, need: g.kick.need, left: g.kick.end - now, voted: !!(you && g.kick.yes[you]) } : null,
    kickRes: g.kickRes && now - g.kickRes.at < KICK_SHOW_MS ? { t: g.kickRes.t, r: g.kickRes.r, n: g.kickRes.n || 0, need: g.kickRes.need || 3, left: KICK_SHOW_MS - (now - g.kickRes.at) } : null,
    spared: Object.keys(g.spared || {}),
    over: st.over ? { result: st.over.result, loser: st.over.loser || null, winner: st.over.winner || null, winners: st.over.winners || null } : null };
}
// who is here / who can be opened: sent along with every answer, so a change in it alone also reaches the page
function presenceKey(vw) { return R.SEATS.map((s) => { const x = vw.seats[s]; return !x.taken ? "-" : (x.online ? "1" : "0") + (x.canOpen ? "o" : ""); }).join(""); }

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
      const g = norm({ id, v: 1, ffa: !!body.ffa, moves: [], seats: {}, over: null, created: Date.now(), host: token.length >= 16 ? token : null, creator: token.length >= 16 ? token : null, started: false, first: "S" });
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
      if (note || drop.length || expired) {
        const out = await update(r, id, (x) => {
          const t = Date.now(), me = seatOf(x, token);
          for (const s of stale(x, t)) if (s !== me) free(x, s, "gone");
          if (me) { x.seen[me] = t; delete x.left[me]; }
          const ended = kickTimeout(x, t);
          if (!drop.length && !ended) x.v--;   // presence alone doesn't count as a change...
        });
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
    const a = q.a;
    const out = await update(r, id, (g) => {
      const now = Date.now();
      for (const s of stale(g, now)) if (!(g.seats[s] && g.seats[s].token === token)) free(g, s, "gone");
      kickTimeout(g, now);
      const mine = seatOf(g, token);
      const st = replay(g);
      if (a === "claim") {   // pick a color (lobby), take over an opened seat (game), or fill a seat after a game
        const s = body.seat;
        if (!R.SEATS.includes(s)) return { error: "No such seat.", status: 400 };
        if (g.banned.includes(token)) return { error: "You were kicked from this table.", status: 403 };
        if (g.started && !st.over && st.out[s]) return { error: "That player is out of this game.", status: 409 };
        if (g.seats[s]) return { error: "That color was just taken.", status: 409 };
        if (mine) {   // before the game starts, a seated player can switch to any free color (tano); Ready marks reset
          if (g.started) return { error: "You already have a seat.", status: 409 };
          g.seats[s] = g.seats[mine]; g.seen[s] = now; delete g.seats[mine]; delete g.seen[mine]; g.ready = {};
          log(g, s, "switch"); return;
        }
        g.seats[s] = { token }; g.seen[s] = now;
        if (!g.host) g.host = token;
        log(g, s, g.started && !st.over ? "takeover" : "join"); return;
      }
      if (!mine) return { error: "Pick a color first.", status: 403 };
      g.seen[mine] = now; delete g.left[mine];
      if (a === "leave") {
        if (!g.started || st.over) { free(g, mine, "left"); return; }
        // mid-game: keep the pieces and the seat, mark it as left so the host can hand it to someone else right away
        g.left[mine] = true; g.seen[mine] = 0; log(g, mine, "left"); return;
      }
      if (a === "ready") {
        if (g.started) return { error: "The game already started.", status: 409 };
        if (body.on === false) delete g.ready[mine]; else g.ready[mine] = true;
        log(g, mine, body.on === false ? "unready" : "ready");
        if (R.SEATS.every((s) => g.seats[s] && g.ready[s])) { g.started = true; g.startAt = now + COUNTDOWN_MS; g.first = randSeat(); g.moves = []; g.over = null; g.log = []; kickNew(g); }   // ready lines are done with
        return;
      }
      if (a === "rules") {   // host only, in the lobby: switch Teams / Free for all; everyone's Ready resets (tano)
        if (g.host !== token) return { error: "Only the host can change the rules.", status: 403 };
        if (g.started) return { error: "The game already started.", status: 409 };
        const ffa = !!body.ffa;
        if (ffa === !!g.ffa) return;
        g.ffa = ffa; g.ready = {}; log(g, mine, ffa ? "ffa" : "teams"); return;
      }
      if (a === "swap") {    // host only, lobby: trade two players' colors (in Teams = move them across teams); Ready resets (tano)
        if (g.host !== token) return { error: "Only the host can swap players.", status: 403 };
        if (g.started) return { error: "The game already started.", status: 409 };
        const x = body.a, y = body.b;
        if (!R.SEATS.includes(x) || !R.SEATS.includes(y) || x === y || !g.seats[x]) return { error: "No such seat.", status: 400 };
        [g.seats[x], g.seats[y]] = [g.seats[y], g.seats[x]];
        [g.seen[x], g.seen[y]] = [g.seen[y], g.seen[x]];
        for (const s of [x, y]) if (!g.seats[s]) { delete g.seats[s]; delete g.seen[s]; }
        g.ready = {}; log(g, y, "swapped"); return;
      }
      if (a === "open") {    // host only: free another player's seat
        const s = body.seat;
        if (g.host !== token) return { error: "Only the host can open a seat.", status: 403 };
        if (!R.SEATS.includes(s) || !g.seats[s] || s === mine) return { error: "No such seat.", status: 400 };
        const awayMs = isOnline(g, s, now) ? 0 : now - (g.seen[s] || 0);
        if (g.started && !st.over && !g.left[s] && awayMs < OPEN_AFTER_MS) return { error: "They're still here.", status: 409 };
        free(g, s, "opened"); return;
      }
      if (a === "move") {
        if (!g.started) return { error: "Waiting for everyone to tap Ready.", status: 409 };
        if (g.startAt && now < g.startAt - 300) return { error: "Starting in a moment.", status: 409 };
        if (st.over) return { error: "The game is over.", status: 409 };
        if (st.turn !== mine) return { error: "Not your turn.", status: 409 };
        if (g.kick) return { error: "Wait for the vote to finish.", status: 409 };
        const from = body.from, to = body.to;
        if (!Array.isArray(from) || !Array.isArray(to)) return { error: "Bad move.", status: 400 };
        const m = R.legal(st, from[0], from[1]).find((x) => x.to[0] === to[0] && x.to[1] === to[1]);
        if (!m) return { error: "Illegal move.", status: 409 };
        g.moves.push({ from: m.from, to: m.to }); return;
      }
      if (a === "resign") {
        if (!g.started || st.over) return { error: "The game isn't running.", status: 409 };
        if (st.out[mine]) return { error: "You're already out.", status: 409 };
        if (g.kick) return { error: "Wait for the vote to finish.", status: 409 };
        g.moves.push({ resign: mine }); return;
      }
      if (a === "kick") {
        const t = body.seat;
        if (!g.started || st.over || (g.startAt && now < g.startAt)) return { error: "The game isn't running.", status: 409 };
        if (!R.SEATS.includes(t) || !g.seats[t] || t === mine) return { error: "No such player.", status: 400 };
        if (st.out[t]) return { error: "They're already out.", status: 409 };
        if (g.kick) return { error: "A vote is already running.", status: 409 };
        if (g.spared[t]) return { error: "They can't be voted on again this game.", status: 409 };
        const need = voters(g, t).length;
        if (need < 2) return { error: "Not enough players to vote.", status: 409 };
        g.kick = { t, yes: { [mine]: 1 }, need, end: now + KICK_MS }; g.kickRes = null; return;
      }
      if (a === "vote") {
        if (!g.kick) return { error: "The vote is over.", status: 409 };
        if (mine === g.kick.t) return { error: "You can't vote on yourself.", status: 403 };
        if (g.kick.yes[mine]) return { error: "You already voted.", status: 409 };
        if (body.on === false) { kickDone(g, "failed", now); return; }
        g.kick.yes[mine] = 1;
        if (voters(g, g.kick.t).every((s) => g.kick.yes[s])) {
          const t = g.kick.t, tok = g.seats[t] && g.seats[t].token;
          g.moves.push({ resign: t, kick: true }); kickDone(g, "kicked", now);
          if (tok) { g.banned.push(tok); free(g, t, "kicked"); }   // off the table for good; their grey pieces stay on the board
        }
        return;
      }
      if (a === "rematch") {   // everyone at the table votes; when all four seats are filled and in, a new game starts
        if (!st.over) return { error: "Finish this game first.", status: 409 };
        if (body.on === false) delete g.rematch[mine]; else g.rematch[mine] = true;
        if (R.SEATS.every((s) => g.seats[s] && g.rematch[s])) {
          g.moves = []; g.over = null; g.rematch = {}; g.ready = {}; g.first = randSeat(); g.startAt = now + COUNTDOWN_MS; g.started = true; g.log = []; kickNew(g);
        }
        return;
      }
      return { error: "Unknown action.", status: 400 };
    });
    if (out.error) return res.status(out.status || 400).json({ error: out.error });
    const vw = view(out.g, token); vw.pv = presenceKey(vw);
    return res.status(200).json(vw);
  } catch (e) {
    return res.status(503).json({ error: "Game server unavailable." });
  }
}
