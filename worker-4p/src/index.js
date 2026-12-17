// TANOMATE 4 Player online. One Durable Object per game keeps the moves and pushes them to every player live.
// The chess page (on Vercel) talks to this Worker: POST /games makes a room, GET /games/:id/ws joins it.
import RULES from "./rules.js";   // same rules file as the chess page (CommonJS / browser global)
import { DurableObject } from "cloudflare:workers";
const R = RULES || globalThis.FourRules;

const IDLE_MS = 7 * 24 * 3600 * 1000;   // a room with no activity for 7 days is deleted
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...CORS } });
const newId = () => { const a = "abcdefghjkmnpqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(8)); return [...b].map((x) => a[x % a.length]).join(""); };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (url.pathname === "/" ) return json({ ok: true, service: "tanomate-4p" });
    if (req.method === "POST" && url.pathname === "/games") {
      const id = newId();
      const stub = env.GAME.get(env.GAME.idFromName(id));
      await stub.init(id);
      return json({ id });
    }
    const m = url.pathname.match(/^\/games\/([a-z0-9]{8})\/(ws|state)$/);
    if (!m) return json({ error: "not found" }, 404);
    const stub = env.GAME.get(env.GAME.idFromName(m[1]));
    if (m[2] === "state") return json(await stub.snapshot(null));
    if (req.headers.get("Upgrade") !== "websocket") return json({ error: "expected websocket" }, 426);
    return stub.fetch(req);
  },
};

export class Game extends DurableObject {
  async init(id) { await this.ctx.storage.put("g", { id, moves: [], seats: {}, over: null, created: Date.now() }); await this.touch(); }
  async load() { return (await this.ctx.storage.get("g")) || null; }
  async touch() { await this.ctx.storage.setAlarm(Date.now() + IDLE_MS); }
  async alarm() { for (const ws of this.ctx.getWebSockets()) try { ws.close(4000, "expired"); } catch (e) {} await this.ctx.storage.deleteAll(); }

  // rebuild the position from the saved moves (cheap, and the rules code is the single source of truth)
  replay(g) {
    let st = R.initial();
    for (const mv of g.moves) { const m = R.legal(st, mv.from[0], mv.from[1]).find((x) => x.to[0] === mv.to[0] && x.to[1] === mv.to[1]); if (!m) break; st = R.move(st, m); }
    if (g.over && !st.over) st.over = g.over;
    return st;
  }
  async snapshot(token) {
    const g = await this.load(); if (!g) return { error: "gone" };
    const you = Object.keys(g.seats).find((s) => g.seats[s].token === token) || null;
    const seats = {}; for (const s of R.SEATS) seats[s] = g.seats[s] ? { taken: true, name: g.seats[s].name || "", online: this.isOnline(g.seats[s].token) } : { taken: false };
    const st = this.replay(g);
    return { type: "state", id: g.id, you, seats, moves: g.moves, turn: st.turn, over: st.over ? { result: st.over.result, loser: st.over.loser, winners: st.over.winners || null } : null };
  }
  isOnline(token) { return this.ctx.getWebSockets().some((w) => (w.deserializeAttachment() || {}).token === token); }

  async fetch(req) {
    const g = await this.load(); if (!g) return new Response("gone", { status: 404 });
    const token = (new URL(req.url).searchParams.get("token") || "").slice(0, 64);
    if (token.length < 16) return new Response("bad token", { status: 400 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ token });
    pair[1].send(JSON.stringify(await this.snapshot(token)));
    await this.broadcastSeats();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  async broadcastSeats() { for (const ws of this.ctx.getWebSockets()) { const { token } = ws.deserializeAttachment() || {}; try { ws.send(JSON.stringify(await this.snapshot(token))); } catch (e) {} } }
  err(ws, msg) { try { ws.send(JSON.stringify({ type: "error", msg })); } catch (e) {} }

  async webSocketMessage(ws, raw) {
    let msg; try { msg = JSON.parse(raw); } catch (e) { return; }
    const { token } = ws.deserializeAttachment() || {};
    const g = await this.load(); if (!g) return this.err(ws, "This game has expired.");
    const mine = Object.keys(g.seats).find((s) => g.seats[s].token === token);
    if (msg.type === "claim") {
      const s = msg.seat;
      if (!R.SEATS.includes(s)) return this.err(ws, "No such seat.");
      if (mine) return this.err(ws, "You already have a seat.");
      if (g.seats[s]) return this.err(ws, "That seat was just taken.");
      g.seats[s] = { token, name: String(msg.name || "").slice(0, 20) };
      await this.ctx.storage.put("g", g); await this.touch(); return this.broadcastSeats();
    }
    if (msg.type === "move") {
      if (!mine) return this.err(ws, "Take a seat first.");
      const st = this.replay(g);
      if (st.over) return this.err(ws, "The game is over.");
      if (st.turn !== mine) return this.err(ws, "Not your turn.");
      if (R.SEATS.some((s) => !g.seats[s])) return this.err(ws, "Waiting for all four players.");
      const from = msg.from, to = msg.to;
      if (!Array.isArray(from) || !Array.isArray(to)) return;
      const m = R.legal(st, from[0], from[1]).find((x) => x.to[0] === to[0] && x.to[1] === to[1]);
      if (!m) return this.err(ws, "Illegal move.");
      g.moves.push({ from: m.from, to: m.to });
      await this.ctx.storage.put("g", g); await this.touch();
      const n = R.move(st, m);
      const out = JSON.stringify({ type: "move", move: { from: m.from, to: m.to }, by: mine, n: g.moves.length });
      for (const w of this.ctx.getWebSockets()) try { w.send(out); } catch (e) {}
      if (n.over) await this.broadcastSeats();
      return;
    }
    if (msg.type === "resign") {
      if (!mine) return;
      const st = this.replay(g); if (st.over) return;
      g.over = { result: "resign", loser: mine, winners: R.TEAM[mine] === 0 ? ["W", "E"] : ["S", "N"] };
      await this.ctx.storage.put("g", g); return this.broadcastSeats();
    }
    if (msg.type === "rematch") {
      if (!mine) return;
      const st = this.replay(g); if (!st.over) return this.err(ws, "Finish this game first.");
      g.moves = []; g.over = null; await this.ctx.storage.put("g", g); await this.touch(); return this.broadcastSeats();
    }
  }
  async webSocketClose(ws) { await this.broadcastSeats(); }
}
