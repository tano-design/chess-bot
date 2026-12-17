var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// wrangler-modules-watch:wrangler:modules-watch
var init_wrangler_modules_watch = __esm({
  "wrangler-modules-watch:wrangler:modules-watch"() {
    init_modules_watch_stub();
  }
});

// ../../wtest/node_modules/wrangler/templates/modules-watch-stub.js
var init_modules_watch_stub = __esm({
  "../../wtest/node_modules/wrangler/templates/modules-watch-stub.js"() {
    init_wrangler_modules_watch();
  }
});

// src/rules.js
var require_rules = __commonJS({
  "src/rules.js"(exports, module) {
    init_modules_watch_stub();
    (function(root) {
      const N = 14, SEATS = ["S", "W", "N", "E"];
      const TEAM = { S: 0, N: 0, W: 1, E: 1 };
      const FWD = { S: [-1, 0], N: [1, 0], W: [0, 1], E: [0, -1] };
      const PROMO_STEPS = 6;
      const onBoard = /* @__PURE__ */ __name((r, c) => r >= 0 && r < N && c >= 0 && c < N && !((r < 3 || r > 10) && (c < 3 || c > 10)), "onBoard");
      const KN = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
      const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]], ALL = DIAG.concat(ORTH);
      function initial() {
        const b = Array.from({ length: N }, () => Array(N).fill(null));
        const back = "rnbqkbnr", backN = "rnbkqbnr";
        for (let i = 0; i < 8; i++) {
          b[13][3 + i] = { s: "S", t: back[i] };
          b[12][3 + i] = { s: "S", t: "p" };
          b[0][3 + i] = { s: "N", t: backN[i] };
          b[1][3 + i] = { s: "N", t: "p" };
          b[3 + i][0] = { s: "W", t: backN[i] };
          b[3 + i][1] = { s: "W", t: "p" };
          b[3 + i][13] = { s: "E", t: back[i] };
          b[3 + i][12] = { s: "E", t: "p" };
        }
        for (const row of b) for (const p of row) if (p) p.moved = false;
        return { board: b, turn: "S", out: {}, over: null, history: [] };
      }
      __name(initial, "initial");
      const clone = /* @__PURE__ */ __name((st) => ({ board: st.board.map((r) => r.map((p) => p ? { ...p } : null)), turn: st.turn, out: { ...st.out }, over: st.over, history: st.history.slice() }), "clone");
      const enemy = /* @__PURE__ */ __name((a, b) => TEAM[a] !== TEAM[b], "enemy");
      function pawnStartLine(s, r, c) {
        return s === "S" ? r === 12 : s === "N" ? r === 1 : s === "W" ? c === 1 : c === 12;
      }
      __name(pawnStartLine, "pawnStartLine");
      function pawnSteps(s, r, c) {
        return s === "S" ? 12 - r : s === "N" ? r - 1 : s === "W" ? c - 1 : 12 - c;
      }
      __name(pawnSteps, "pawnSteps");
      function attacks(st, s, tr, tc) {
        const b = st.board;
        for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
          const p = b[r][c];
          if (!p || p.s !== s) continue;
          const dr = tr - r, dc = tc - c;
          if (p.t === "p") {
            const [fr, fc] = FWD[s];
            if (fr ? dr === fr && Math.abs(dc) === 1 : dc === fc && Math.abs(dr) === 1) return true;
            continue;
          }
          if (p.t === "n") {
            if (Math.abs(dr) === 1 && Math.abs(dc) === 2 || Math.abs(dr) === 2 && Math.abs(dc) === 1) return true;
            continue;
          }
          if (p.t === "k") {
            if (Math.max(Math.abs(dr), Math.abs(dc)) === 1) return true;
            continue;
          }
          const diag = Math.abs(dr) === Math.abs(dc) && dr !== 0, orth = dr === 0 !== (dc === 0);
          if (!(diag && (p.t === "b" || p.t === "q") || orth && (p.t === "r" || p.t === "q"))) continue;
          const sr = Math.sign(dr), sc = Math.sign(dc);
          let rr = r + sr, cc = c + sc, clear = true;
          while (rr !== tr || cc !== tc) {
            if (!onBoard(rr, cc) || b[rr][cc]) {
              clear = false;
              break;
            }
            rr += sr;
            cc += sc;
          }
          if (clear) return true;
        }
        return false;
      }
      __name(attacks, "attacks");
      function attackedByEnemy(st, s, r, c) {
        return SEATS.some((o) => enemy(s, o) && !st.out[o] && attacks(st, o, r, c));
      }
      __name(attackedByEnemy, "attackedByEnemy");
      function kingOf(st, s) {
        for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
          const p = st.board[r][c];
          if (p && p.s === s && p.t === "k") return [r, c];
        }
        return null;
      }
      __name(kingOf, "kingOf");
      function inCheck(st, s) {
        const k = kingOf(st, s);
        return !!k && attackedByEnemy(st, s, k[0], k[1]);
      }
      __name(inCheck, "inCheck");
      function pseudo(st, r, c) {
        const b = st.board, p = b[r][c], out = [];
        if (!p) return out;
        const add = /* @__PURE__ */ __name((tr, tc, extra) => out.push({ from: [r, c], to: [tr, tc], ...extra }), "add");
        if (p.t === "p") {
          const [fr, fc] = FWD[p.s];
          const r1 = r + fr, c1 = c + fc;
          if (onBoard(r1, c1) && !b[r1][c1]) {
            add(r1, c1);
            const r2 = r1 + fr, c2 = c1 + fc;
            if (pawnStartLine(p.s, r, c) && onBoard(r2, c2) && !b[r2][c2]) add(r2, c2);
          }
          const side = fr ? [[fr, 1], [fr, -1]] : [[1, fc], [-1, fc]];
          for (const [dr, dc] of side) {
            const tr = r + dr, tc = c + dc;
            if (onBoard(tr, tc) && b[tr][tc] && enemy(p.s, b[tr][tc].s)) add(tr, tc);
          }
          for (const m of out) if (pawnSteps(p.s, m.to[0], m.to[1]) >= PROMO_STEPS) m.promo = "q";
          return out;
        }
        if (p.t === "n" || p.t === "k") {
          for (const [dr, dc] of p.t === "n" ? KN : ALL) {
            const tr = r + dr, tc = c + dc;
            if (onBoard(tr, tc) && (!b[tr][tc] || enemy(p.s, b[tr][tc].s))) add(tr, tc);
          }
          if (p.t === "k" && !p.moved) castles(st, r, c, add);
          return out;
        }
        const dirs = p.t === "b" ? DIAG : p.t === "r" ? ORTH : ALL;
        for (const [dr, dc] of dirs) {
          let tr = r + dr, tc = c + dc;
          while (onBoard(tr, tc)) {
            const q = b[tr][tc];
            if (q) {
              if (enemy(p.s, q.s)) add(tr, tc);
              break;
            }
            add(tr, tc);
            tr += dr;
            tc += dc;
          }
        }
        return out;
      }
      __name(pseudo, "pseudo");
      function castles(st, r, c, add) {
        const b = st.board, s = b[r][c].s;
        if (attackedByEnemy(st, s, r, c)) return;
        const horiz = s === "S" || s === "N";
        for (const d of [-1, 1]) {
          let rr = r, cc = c, path = [];
          while (true) {
            if (horiz) cc += d;
            else rr += d;
            if (!onBoard(rr, cc)) {
              path = null;
              break;
            }
            if (b[rr][cc]) break;
            path.push([rr, cc]);
          }
          if (!path) continue;
          const rook = b[rr][cc];
          if (!rook || rook.s !== s || rook.t !== "r" || rook.moved) continue;
          const k1 = horiz ? [r, c + d] : [r + d, c], k2 = horiz ? [r, c + 2 * d] : [r + 2 * d, c];
          if (attackedByEnemy(st, s, k1[0], k1[1]) || attackedByEnemy(st, s, k2[0], k2[1])) continue;
          add(k2[0], k2[1], { castle: { rook: [rr, cc], rookTo: k1 } });
        }
      }
      __name(castles, "castles");
      function apply(st, m) {
        const n = clone(st), b = n.board, [fr, fc] = m.from, [tr, tc] = m.to, p = b[fr][fc];
        const cap = b[tr][tc];
        b[tr][tc] = { ...p, moved: true, t: m.promo || p.t };
        b[fr][fc] = null;
        if (m.castle) {
          const [rr, rc] = m.castle.rook, [kr, kc] = m.castle.rookTo;
          b[kr][kc] = { ...b[rr][rc], moved: true };
          b[rr][rc] = null;
        }
        n.history.push({ seat: st.turn, from: m.from, to: m.to, piece: p.t, cap: cap ? { s: cap.s, t: cap.t } : null, promo: m.promo || null, castle: m.castle ? Math.abs(m.castle.rook[0] - m.from[0]) + Math.abs(m.castle.rook[1] - m.from[1]) === 3 ? "O-O" : "O-O-O" : null, prev: st });
        return n;
      }
      __name(apply, "apply");
      function legal(st, r, c) {
        const p = st.board[r][c];
        if (!p || p.s !== st.turn || st.over) return [];
        return pseudo(st, r, c).filter((m) => !inCheck(apply(st, m), p.s));
      }
      __name(legal, "legal");
      function allLegal(st, s) {
        const save = st.turn;
        st.turn = s;
        const out = [];
        for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
          const p = st.board[r][c];
          if (p && p.s === s) out.push(...legal(st, r, c));
        }
        st.turn = save;
        return out;
      }
      __name(allLegal, "allLegal");
      const nextSeat = /* @__PURE__ */ __name((st, s) => {
        let i = SEATS.indexOf(s);
        do {
          i = (i + 1) % 4;
        } while (st.out[SEATS[i]]);
        return SEATS[i];
      }, "nextSeat");
      function move(st, m) {
        const victim = st.board[m.to[0]][m.to[1]];
        let n = apply(st, m);
        n.turn = nextSeat(n, st.turn);
        const win = /* @__PURE__ */ __name((loser, result) => {
          n.over = { result, loser, winners: TEAM[loser] === 0 ? ["W", "E"] : ["S", "N"] };
        }, "win");
        if (victim && victim.t === "k") {
          win(victim.s, "kingtaken");
          return n;
        }
        for (const s2 of SEATS) if (s2 !== st.turn && enemy(s2, st.turn) && inCheck(n, s2) && !allLegal(n, s2).length) {
          win(s2, "mate");
          return n;
        }
        const s = n.turn;
        if (!allLegal(n, s).length) {
          if (inCheck(n, s)) win(s, "mate");
          else n.over = { result: "stalemate", loser: s };
        }
        return n;
      }
      __name(move, "move");
      const FILES = "abcdefghijklmn";
      const sqName = /* @__PURE__ */ __name(([r, c]) => FILES[c] + (N - r), "sqName");
      function san(h) {
        if (h.castle) return h.castle;
        const P = h.piece === "p" ? "" : h.piece.toUpperCase();
        return P + sqName(h.from) + (h.cap ? "x" : "-") + sqName(h.to) + (h.promo ? "=Q" : "");
      }
      __name(san, "san");
      const api = { N, SEATS, TEAM, onBoard, initial, legal, allLegal, move, inCheck, kingOf, sqName, san, clone };
      if (typeof module !== "undefined") module.exports = api;
      else root.FourRules = api;
    })(typeof globalThis !== "undefined" ? globalThis : exports);
  }
});

// .wrangler/tmp/bundle-hS4P2J/middleware-loader.entry.ts
init_modules_watch_stub();

// .wrangler/tmp/bundle-hS4P2J/middleware-insertion-facade.js
init_modules_watch_stub();

// src/index.js
init_modules_watch_stub();
var import_rules = __toESM(require_rules());
import { DurableObject } from "cloudflare:workers";
var R = import_rules.default || globalThis.FourRules;
var IDLE_MS = 7 * 24 * 3600 * 1e3;
var CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
var json = /* @__PURE__ */ __name((o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", ...CORS } }), "json");
var newId = /* @__PURE__ */ __name(() => {
  const a = "abcdefghjkmnpqrstuvwxyz23456789", b = crypto.getRandomValues(new Uint8Array(8));
  return [...b].map((x) => a[x % a.length]).join("");
}, "newId");
var src_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (url.pathname === "/") return json({ ok: true, service: "tanomate-4p" });
    if (req.method === "POST" && url.pathname === "/games") {
      const id = newId();
      const stub2 = env.GAME.get(env.GAME.idFromName(id));
      await stub2.init(id);
      return json({ id });
    }
    const m = url.pathname.match(/^\/games\/([a-z0-9]{8})\/(ws|state)$/);
    if (!m) return json({ error: "not found" }, 404);
    const stub = env.GAME.get(env.GAME.idFromName(m[1]));
    if (m[2] === "state") return json(await stub.snapshot(null));
    if (req.headers.get("Upgrade") !== "websocket") return json({ error: "expected websocket" }, 426);
    return stub.fetch(req);
  }
};
var Game = class extends DurableObject {
  static {
    __name(this, "Game");
  }
  async init(id) {
    await this.ctx.storage.put("g", { id, moves: [], seats: {}, over: null, created: Date.now() });
    await this.touch();
  }
  async load() {
    return await this.ctx.storage.get("g") || null;
  }
  async touch() {
    await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
  }
  async alarm() {
    for (const ws of this.ctx.getWebSockets()) try {
      ws.close(4e3, "expired");
    } catch (e) {
    }
    await this.ctx.storage.deleteAll();
  }
  // rebuild the position from the saved moves (cheap, and the rules code is the single source of truth)
  replay(g) {
    let st = R.initial();
    for (const mv of g.moves) {
      const m = R.legal(st, mv.from[0], mv.from[1]).find((x) => x.to[0] === mv.to[0] && x.to[1] === mv.to[1]);
      if (!m) break;
      st = R.move(st, m);
    }
    if (g.over && !st.over) st.over = g.over;
    return st;
  }
  async snapshot(token) {
    const g = await this.load();
    if (!g) return { error: "gone" };
    const you = Object.keys(g.seats).find((s) => g.seats[s].token === token) || null;
    const seats = {};
    for (const s of R.SEATS) seats[s] = g.seats[s] ? { taken: true, name: g.seats[s].name || "", online: this.isOnline(g.seats[s].token) } : { taken: false };
    const st = this.replay(g);
    return { type: "state", id: g.id, you, seats, moves: g.moves, turn: st.turn, over: st.over ? { result: st.over.result, loser: st.over.loser, winners: st.over.winners || null } : null };
  }
  isOnline(token) {
    return this.ctx.getWebSockets().some((w) => (w.deserializeAttachment() || {}).token === token);
  }
  async fetch(req) {
    const g = await this.load();
    if (!g) return new Response("gone", { status: 404 });
    const token = (new URL(req.url).searchParams.get("token") || "").slice(0, 64);
    if (token.length < 16) return new Response("bad token", { status: 400 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ token });
    pair[1].send(JSON.stringify(await this.snapshot(token)));
    await this.broadcastSeats();
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  async broadcastSeats() {
    for (const ws of this.ctx.getWebSockets()) {
      const { token } = ws.deserializeAttachment() || {};
      try {
        ws.send(JSON.stringify(await this.snapshot(token)));
      } catch (e) {
      }
    }
  }
  err(ws, msg) {
    try {
      ws.send(JSON.stringify({ type: "error", msg }));
    } catch (e) {
    }
  }
  async webSocketMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }
    const { token } = ws.deserializeAttachment() || {};
    const g = await this.load();
    if (!g) return this.err(ws, "This game has expired.");
    const mine = Object.keys(g.seats).find((s) => g.seats[s].token === token);
    if (msg.type === "claim") {
      const s = msg.seat;
      if (!R.SEATS.includes(s)) return this.err(ws, "No such seat.");
      if (mine) return this.err(ws, "You already have a seat.");
      if (g.seats[s]) return this.err(ws, "That seat was just taken.");
      g.seats[s] = { token, name: String(msg.name || "").slice(0, 20) };
      await this.ctx.storage.put("g", g);
      await this.touch();
      return this.broadcastSeats();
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
      await this.ctx.storage.put("g", g);
      await this.touch();
      const n = R.move(st, m);
      const out = JSON.stringify({ type: "move", move: { from: m.from, to: m.to }, by: mine, n: g.moves.length });
      for (const w of this.ctx.getWebSockets()) try {
        w.send(out);
      } catch (e) {
      }
      if (n.over) await this.broadcastSeats();
      return;
    }
    if (msg.type === "resign") {
      if (!mine) return;
      const st = this.replay(g);
      if (st.over) return;
      g.over = { result: "resign", loser: mine, winners: R.TEAM[mine] === 0 ? ["W", "E"] : ["S", "N"] };
      await this.ctx.storage.put("g", g);
      return this.broadcastSeats();
    }
    if (msg.type === "rematch") {
      if (!mine) return;
      const st = this.replay(g);
      if (!st.over) return this.err(ws, "Finish this game first.");
      g.moves = [];
      g.over = null;
      await this.ctx.storage.put("g", g);
      await this.touch();
      return this.broadcastSeats();
    }
  }
  async webSocketClose(ws) {
    await this.broadcastSeats();
  }
};

// ../../wtest/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
init_modules_watch_stub();
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../wtest/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
init_modules_watch_stub();
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-hS4P2J/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// ../../wtest/node_modules/wrangler/templates/middleware/common.ts
init_modules_watch_stub();
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-hS4P2J/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  Game,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
