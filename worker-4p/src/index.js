// TANOMATE 4 Player online, Cloudflare version: one Durable Object per table.
// Same HTTP API as the Vercel function (api/4p.js), so the page works with either:
//   POST /api/4p?a=create  body { ffa, token }  -> { id }
//   GET  /api/4p?id=..&token=..&v=N&pv=..      -> full state, or { same: true } if nothing changed
//   POST /api/4p?a=claim|leave|ready|open|rules|swap|bot|level|boot|move|resign|rematch|lobby|kick|draw|vote  body { id, token, ... }
// Plus the reason to be here: GET /api/4p/ws?id=..&token=.. opens a WebSocket, and every change is pushed to every
// player the moment it happens (no 1.5s polling). An open socket also counts as "this player is here".
// The table logic is lib/four-table.js, shared with the Vercel function. Every move is checked with four-rules.js.
import { DurableObject } from "cloudflare:workers";
import {
  TTL_S, ONLINE_MS, LOBBY_DROP_MS, OPEN_AFTER_MS, KICK_SHOW_MS,
  newId, norm, makeTable, seatOf, touch, act, view, presenceKey, flagAt, botAt,
} from "../../lib/four-table.js";
const R = globalThis.FourRules;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const CLOSED = "This table has closed. Start a new one.";

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "");
    if (path !== "/api/4p" && path !== "/api/4p/ws") return json({ error: "Not found." }, 404);
    const q = Object.fromEntries(url.searchParams);
    let body = {};
    if (req.method === "POST") { try { body = await req.json(); } catch (e) { body = {}; } }
    const token = String(q.token || body.token || "").slice(0, 64);
    const table = (id) => env.GAME.get(env.GAME.idFromName(id));
    try {
      if (req.method === "POST" && q.a === "create") {
        for (let i = 0; i < 5; i++) {
          const id = newId();
          if (await table(id).create(id, token, !!body.ffa, body.tc, body.theme)) return json({ id });
        }
        return json({ error: "Busy, try again." }, 409);
      }
      const id = String(q.id || body.id || "");
      if (!/^[a-z0-9]{8}$/.test(id)) return json({ error: "Bad table link." }, 400);
      if (path === "/api/4p/ws") {
        if (req.headers.get("Upgrade") !== "websocket") return json({ error: "Expected a WebSocket." }, 426);
        return table(id).fetch(req);
      }
      if (req.method === "GET") { const out = await table(id).get(token, Number(q.v || 0), q.pv || ""); return json(out.body, out.status); }
      if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
      if (token.length < 16) return json({ error: "Bad token." }, 400);
      const out = await table(id).act(q.a, body, token);
      return json(out.body, out.status);
    } catch (e) {
      return json({ error: "Game server unavailable." }, 503);
    }
  },
};

export class Game extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.g = undefined;   // the table, loaded from storage on first use (and again after the object wakes from hibernation)
  }
  async load() {
    if (this.g === undefined) { const g = await this.ctx.storage.get("g"); this.g = g ? norm(g) : null; }
    return this.g;
  }
  async save() { this.g.active = Date.now(); await this.ctx.storage.put("g", this.g); await this.plan(); }

  // tokens with an open socket right now
  liveTokens() {
    const set = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === this.closing || ws.readyState > 1) continue;   // a socket that is closing doesn't count
      const a = ws.deserializeAttachment(); if (a && a.token) set.add(a.token);
    }
    return set;
  }
  // an open socket = here: refresh those seats' "last seen" so the shared logic (12s online, 30s lobby drop) sees them
  mark(now) {
    const live = this.liveTokens();
    for (const s of R.SEATS) if (this.g.seats[s] && live.has(this.g.seats[s].token) && !this.g.left[s]) this.g.seen[s] = now;
  }
  out(token) { const vw = view(this.g, token); vw.pv = presenceKey(vw); return vw; }
  // push every connected player their own view (each one sees "you", host, etc. for their seat)
  broadcast() {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === this.closing) continue;
      const a = ws.deserializeAttachment() || {};
      try { ws.send(JSON.stringify(this.out(a.token))); } catch (e) {}
    }
  }

  async create(id, token, ffa, tc, theme) {
    if (await this.load()) return false;   // that id is taken
    this.g = makeTable(id, token, ffa, tc, theme);
    await this.save();
    return true;
  }

  async get(token, v, pv) {
    if (!(await this.load())) return { status: 404, body: { error: CLOSED } };
    const now = Date.now();
    this.mark(now);
    const before = presenceKey(view(this.g, token));
    if (touch(this.g, token, now)) { this.g.v++; await this.save(); this.broadcast(); }
    else if (seatOf(this.g, token)) { this.g.active = now; await this.ctx.storage.put("g", this.g); }   // presence alone: no new version. Only a seated player keeps a table alive
    const vw = this.out(token);
    if (before !== vw.pv) this.broadcast();
    if (v === this.g.v && pv === vw.pv && !vw.startIn && !vw.kick && !vw.kickRes) return { status: 200, body: { same: true } };
    return { status: 200, body: vw };
  }

  async act(a, body, token) {
    if (!(await this.load())) return { status: 404, body: { error: CLOSED } };
    const now = Date.now();
    this.mark(now);
    const res = act(this.g, a, body || {}, token, now);
    if (res && res.error) return { status: res.status || 400, body: { error: res.error } };
    this.g.v++;
    await this.save();
    this.broadcast();
    return { status: 200, body: this.out(token) };
  }

  // WebSocket: hibernation API, so an idle table costs nothing while players think
  async fetch(req) {
    if (!(await this.load())) return json({ error: CLOSED }, 404);
    const url = new URL(req.url);
    const token = String(url.searchParams.get("token") || "").slice(0, 64);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ token });
    const now = Date.now();
    this.mark(now);
    if (touch(this.g, token, now)) this.g.v++;
    await this.save();
    this.broadcast();   // the new socket gets the table right away; everyone else sees this player come online
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  async webSocketMessage(ws, msg) {
    if (msg === "ping") { try { ws.send("pong"); } catch (e) {} }
  }
  async webSocketClose(ws) { await this.gone(ws); }
  async webSocketError(ws) { await this.gone(ws); }
  async gone(ws) {
    this.closing = ws;
    try { ws.close(1000, "bye"); } catch (e) {}
    if (!(await this.load())) { this.closing = null; return; }
    // their seat keeps the time they were last here; the alarm flips them to Away (12s), frees a lobby seat (30s) or lets
    // the host open it (2 min), and pushes each of those to the others
    this.mark(Date.now());
    await this.ctx.storage.put("g", this.g);
    await this.plan();
    this.closing = null;
  }

  // timers: the next moment something changes on its own (a vote runs out, a seat goes Away, the table expires)
  async plan() {
    if (!this.g) return;
    const g = this.g, now = Date.now(), live = this.liveTokens(), t = [];
    if (g.kick) t.push(g.kick.end);
    if (g.kickRes) t.push(g.kickRes.at + KICK_SHOW_MS);
    if (g.startAt && g.startAt > now) t.push(g.startAt);
    const fa = flagAt(g); if (fa) t.push(fa);   // someone's clock runs out
    for (const s of R.SEATS) {
      if (!g.seats[s] || live.has(g.seats[s].token)) continue;
      const seen = g.seen[s] || 0;
      t.push(seen + ONLINE_MS, g.started ? seen + OPEN_AFTER_MS : seen + LOBBY_DROP_MS);
    }
    const ba = botAt(g, now); if (ba) t.push(Math.max(ba, now + 100));   // a Bogey's turn
    t.push((g.active || now) + TTL_S * 1000);
    const next = Math.min(...t.filter((x) => x > now + 50));
    if (Number.isFinite(next)) await this.ctx.storage.setAlarm(next + 100);
  }
  async alarm() {
    if (!(await this.load())) return;
    const now = Date.now();
    if (!this.liveTokens().size && now - (this.g.active || 0) >= TTL_S * 1000) {   // 4h with nobody here: the table closes
      await this.ctx.storage.deleteAll(); this.g = null; return;
    }
    this.mark(now);
    if (touch(this.g, null, now)) { this.g.v++; await this.ctx.storage.put("g", this.g); }
    this.broadcast();
    await this.plan();
  }
}
