// TANOMATE 4 Player online: the table logic, shared by the Vercel function (api/4p.js, Redis + polling)
// and the Cloudflare Worker (worker-4p/, Durable Object + WebSocket push). Same rules, same answers.
// A table goes: lobby (pick a color) -> ready check (all four tap Ready) -> 3s countdown -> play -> over
// -> rematch vote (all four tap Rematch) -> new game, new random first player. (flow agreed with tano 2026-12-17)
import "../public/chess/four-rules.js";
import "../public/chess/bogey-bot.js";
const R = globalThis.FourRules, Bot = globalThis.BogeyBot;

// Bogeys: the bot players the host can put in empty seats (tano 12-25, online only). Each has its own level
export const BOGEY_MAX = 3;
export const BOGEY_FLY_MS = 960;         // its cursor takes this long to carry the piece over; the next player's time starts when it lands
export const BOGEY_MS = 1400;            // a Bogey waits this long before moving, so people can follow it
export const BOGEY_QUIET = 50;           // with Bogeys at the table: 50 rounds with no capture and no pawn move is a draw, so is the same position three times
export const LEVELS = {                  // how hard they play. wild = how often Rookie just plays anything
  rookie: { depth: 1, nodes: 2000, slack: 1.2, wild: 0.2 },
  veteran: { depth: 2, nodes: 8000, slack: 0.35, wild: 0 },
  ace: { depth: 4, nodes: 40000, slack: 0.1, wild: 0 },
};
export const LEVEL_DEFAULT = "veteran";
export const isBot = (g, s) => !!(g.seats[s] && g.seats[s].bot);
const levelOf = (g, s) => (LEVELS[g.seats[s].level] ? g.seats[s].level : g.level);
const humans = (g) => R.SEATS.filter((s) => g.seats[s] && !g.seats[s].bot);
const bots = (g) => R.SEATS.filter((s) => isBot(g, s));

export const TTL_S = 4 * 3600;           // a table with no activity for 4 hours closes (tano, 12-18; was 12h). Moves + open pages keep it alive
export const ONLINE_MS = 12000;          // a seat counts as here if that player's page checked in within 12s
export const LOBBY_DROP_MS = 30000;      // before the game starts: a seat whose page is gone for 30s opens up again (no "Away" in the lobby)
export const OPEN_AFTER_MS = 120000;     // during a game: the host can open a seat that has been away for 2 minutes (or right away if they left)
export const COUNTDOWN_MS = 3000;        // 3, 2, 1 once everyone is ready
export const KICK_MS = 20000;            // vote to kick: the other 3 players have 20s to all vote yes (tano)
export const KICK_SHOW_MS = 2500;        // how long everyone sees KICKED / VOTE FAILED
export const LOG_MAX = 6;
// chess clock (tano 12-18: per player, not per move, so letting time run out is never a free move).
// The host picks one in the lobby: minutes each + seconds added after every move. Out of time = out, like resigning
export const CLOCKS = { "5+3": [300000, 3000], "10+5": [600000, 5000], "15+10": [900000, 10000], off: null };
export const THEMES = ["standard", "signal", "hazard", "arctic", "neon", "ember"];   // color themes, cosmetic only (same list as four-player.js)
export const CLOCK_DEFAULT = "10+5";                // join / leave / ready lines kept for the activity feed
export const newId = () => { const a = "abcdefghjkmnpqrstuvwxyz23456789"; let s = ""; for (let i = 0; i < 8; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };
export const randSeat = () => R.SEATS[Math.floor(Math.random() * 4)];

// older tables (made before the ready check) get the new fields
export function norm(g) {
  g.seen = g.seen || {}; g.ready = g.ready || {}; g.rematch = g.rematch || {}; g.left = g.left || {}; g.log = g.log || [];
  if (g.started === undefined) g.started = g.moves.length > 0 || R.SEATS.every((s) => g.seats[s]);
  if (!g.first) g.first = "S";
  if (!g.call) g.call = R.drawCalls();   // callsigns, kept through rematches
  g.spared = g.spared || {};
  if (g.tc === undefined) g.tc = "off";    // tables from before the clock: no clock
  if (!THEMES.includes(g.theme)) g.theme = "standard";   // tables from before color themes
  if (!LEVELS[g.level]) g.level = LEVEL_DEFAULT;
  g.botAt = g.botAt || 0;
  g.banned = g.banned || [];             // tokens of kicked players: they can't come back to this table (tano)
  if (g.creator === undefined) g.creator = g.host || null;   // only the player who made the table gets the invite link             // players a failed kick vote protects for the rest of this game
  return g;
}
export function replay(g) {
  let st = R.initial(!!g.ffa, g.first);
  for (const mv of g.moves) {
    if (mv.resign) { if (st.over) break; st = R.resign(st, mv.resign); continue; }   // a kick is stored as a resign (kick: true)
    const m = R.legal(st, mv.from[0], mv.from[1]).find((x) => x.to[0] === mv.to[0] && x.to[1] === mv.to[1]); if (!m) break; st = R.move(st, m); }
  if (g.over && !st.over) st.over = g.over;
  return st;
}
export const seatOf = (g, token) => R.SEATS.find((s) => g.seats[s] && g.seats[s].token === token) || null;
export const isOnline = (g, s, now) => now - (g.seen[s] || 0) < ONLINE_MS;
export const log = (g, s, e) => { g.log.push({ s, e, at: Date.now() }); if (g.log.length > LOG_MAX) g.log = g.log.slice(-LOG_MAX); };
export function free(g, s, why) {   // empty a seat; in the lobby that also clears everyone's Ready
  const tok = g.seats[s] && g.seats[s].token;
  delete g.seats[s]; delete g.seen[s]; delete g.left[s]; delete g.rematch[s];
  if (!g.started) g.ready = {};
  const away = why === "gone" && tok && tok === g.creator;
  if (away) g.back = true;
  if (tok && g.host === tok) { const next = humans(g)[0]; g.host = next ? g.seats[next].token : away ? tok : null; }   // host role passes on (an empty table waits for its creator)
  log(g, s, why);
}
// vote to kick (online only, tano 2026-12-18): any player starts it on another player, their own yes counts at once.
// All 3 others must vote yes within 20s. One no, or time running out, cancels it and that player can't be voted on
// again this game. Kicked = their pieces go grey, same as resigning. Moves wait while a vote runs. Votes stay anonymous.
// voters = everyone else still seated (after a kick in free for all, that's the 2 left)
export const voters = (g, t) => R.SEATS.filter((s) => s !== t && g.seats[s] && !g.seats[s].bot);   // Bogeys don't vote
export function kickDone(g, r, now) { if (g.turnAt) g.turnAt = Math.min(now, g.turnAt + Math.max(0, now - (g.kick.end - KICK_MS))); g.kickRes = { t: g.kick.t, draw: g.kick.draw || null, r, at: now, n: Object.keys(g.kick.yes).length, need: g.kick.need }; if (r === "failed") g.spared[g.kick.draw ? "draw:" + g.kick.draw : g.kick.t] = true; g.kick = null; }
// offer draw (online, tano 12-21): same card and clock freeze as a kick vote. Everyone else still playing has to say yes
// (partner and both opponents in Teams). One no or time running out cancels it, and that player can't offer again this game
export const drawVoters = (g, st, by) => R.SEATS.filter((s) => s !== by && g.seats[s] && !g.seats[s].bot && !st.out[s]);
export function kickTimeout(g, now) { if (g.kick && now >= g.kick.end) { kickDone(g, "failed", now); return true; } return false; }
export const kickNew = (g) => { g.kick = null; g.kickRes = null; g.spared = {}; };
// lobby seats whose page is gone, to free on this request
export const stale = (g, now) => (g.started ? [] : humans(g).filter((s) => now - (g.seen[s] || 0) > LOBBY_DROP_MS));

export function view(g, token) {
  const you = seatOf(g, token), now = Date.now(), seats = {};
  const st = replay(g);
  const host = !!token && g.host === token;
  for (const s of R.SEATS) {
    if (!g.seats[s]) { seats[s] = { taken: false }; continue; }
    if (g.seats[s].bot) { seats[s] = { taken: true, bot: +g.seats[s].bot, level: levelOf(g, s), picked: !!g.seats[s].level, online: true, left: false, ready: true, rematch: true, canOpen: false }; continue; }
    const on = s === you || isOnline(g, s, now), awayMs = on ? 0 : now - (g.seen[s] || 0);
    seats[s] = { taken: true, online: on, left: !!g.left[s], ready: !!g.ready[s], rematch: !!g.rematch[s],
      canOpen: host && s !== you && (!g.started || st.over || g.left[s] || awayMs >= OPEN_AFTER_MS) };
  }
  const hostSeat = g.host ? R.SEATS.find((s) => g.seats[s] && g.seats[s].token === g.host) || null : null;   // everyone sees who hosts (crown)
  return { id: g.id, v: g.v, ffa: !!g.ffa, call: g.call, you, host, hostSeat, hasHost: !!g.host, seats, moves: g.moves, first: g.first, started: !!g.started,
    startIn: g.started && g.startAt ? Math.max(0, g.startAt - now) : 0, log: g.log.slice(-3), now,
    turn: st.turn, out: st.out,
    banned: !!token && g.banned.includes(token), creator: !!token && g.creator === token,
    kick: g.kick && now < g.kick.end ? { t: g.kick.t, draw: g.kick.draw || null, ask: !!(you && g.kick.who && g.kick.who.includes(you)), n: Object.keys(g.kick.yes).length, need: g.kick.need, left: g.kick.end - now, voted: !!(you && g.kick.yes[you]) } : null,
    kickRes: g.kickRes && now - g.kickRes.at < KICK_SHOW_MS ? { t: g.kickRes.t, draw: g.kickRes.draw || null, r: g.kickRes.r, n: g.kickRes.n || 0, need: g.kickRes.need || 3, left: KICK_SHOW_MS - (now - g.kickRes.at) } : null,
    spared: Object.keys(g.spared || {}),
    tc: g.tc, theme: g.theme, level: g.level, clock: clockView(g, st, now),
    over: st.over ? { result: st.over.result, loser: st.over.loser || null, winner: st.over.winner || null, winners: st.over.winners || null, why: st.over.why || null } : null };
}
// who is here / who can be opened: sent along with every answer, so a change in it alone also reaches the page
export function presenceKey(vw) { return R.SEATS.map((s) => { const x = vw.seats[s]; return !x.taken ? "-" : (x.online ? "1" : "0") + (x.canOpen ? "o" : ""); }).join(""); }


export function makeTable(id, token, ffa, tc, theme) {
  const tok = token.length >= 16 ? token : null;
  const g = norm({ id, v: 1, ffa: !!ffa, tc: tc in CLOCKS ? tc : CLOCK_DEFAULT, theme: THEMES.includes(theme) ? theme : "standard", moves: [], seats: {}, over: null, created: Date.now(), host: tok, creator: tok, started: false, first: "S" });
  if (tok) seat(g, tok, Date.now());   // the creator sits down right away and can Switch in the lobby (tano)
  return g;
}

// put this player on the first free color
function seat(g, token, now) {
  const s = R.SEATS.find((x) => !g.seats[x]);
  if (!s) return false;
  g.seats[s] = { token }; g.seen[s] = now; if (!g.host) g.host = token; log(g, s, "join");
  return true;
}
// the creator's page was gone long enough to lose the seat (e.g. sending the link from their phone): seat them again
export const comingBack = (g, token) => !!(g.back && token && g.creator === token && !g.started && !seatOf(g, token));

// the GET-side housekeeping: note that this player is here, free lobby seats whose page is gone, end a timed-out vote.
// Returns true if something other than presence changed (so the version goes up).
export function touch(g, token, now) {
  const me = seatOf(g, token);
  let changed = false;
  for (const s of stale(g, now)) if (s !== me) { free(g, s, "gone"); changed = true; }
  if (me) { g.seen[me] = now; delete g.left[me]; }
  if (comingBack(g, token) && seat(g, token, now)) { delete g.back; changed = true; }
  if (kickTimeout(g, now)) changed = true;
  if (flag(g, now)) changed = true;
  if (botStep(g, now)) changed = true;
  return changed;
}

// one player action. Changes g in place; returns { error, status } if it isn't allowed.
function act0(g, a, body, token, now) {
  for (const s of stale(g, now)) if (!(g.seats[s] && g.seats[s].token === token)) free(g, s, "gone");
  kickTimeout(g, now);
  const mine = seatOf(g, token);
  const st = replay(g);
  if (a === "claim") {   // pick a color (lobby), take over an opened seat (game), or fill a seat after a game
    const s = body.seat;
    if (!R.SEATS.includes(s)) return { error: "No such seat.", status: 400 };
    if (g.banned.includes(token)) return { error: "You were kicked from this table.", status: 403 };
    if (g.started && !st.over && st.out[s]) return { error: "That player is out of this game.", status: 409 };
    if (isBot(g, s) && !g.started && !mine) delete g.seats[s];   // a person joining takes a Bogey's place in the lobby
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
  if (a === "bot") {   // host only: put a Bogey in an empty seat, or take one out
    if (g.host !== token) return { error: "Only the host can add a Bogey.", status: 403 };
    const s = body.seat;
    if (!R.SEATS.includes(s)) return { error: "No such seat.", status: 400 };
    if (body.on === false) {
      if (!isBot(g, s)) return { error: "No Bogey there.", status: 400 };
      delete g.seats[s]; delete g.seen[s]; if (!g.started) g.ready = {}; log(g, s, "botout"); return;
    }
    if (g.started && !st.over && st.out[s]) return { error: "That player is out of this game.", status: 409 };
    if (bots(g).length >= BOGEY_MAX) return { error: "Three Bogeys at most.", status: 409 };
    if (g.seats[s]) {   // taking over from someone who left (or has been away 2 minutes) mid-game
      const awayMs = isOnline(g, s, now) ? 0 : now - (g.seen[s] || 0);
      if (s === mine || g.seats[s].bot || !g.started || st.over || (!g.left[s] && awayMs < OPEN_AFTER_MS)) return { error: "That color was just taken.", status: 409 };
      free(g, s, "opened");
    }
    let n = 1; while (bots(g).some((x) => +g.seats[x].bot === n)) n++;   // Bogey-1, 2, 3
    g.seats[s] = { bot: n }; log(g, s, "bot"); startIfReady(g, now); return;
  }
  if (a === "level") {   // host only: each Bogey has its own level (tano 12-26). No seat = every Bogey at the table
    if (g.host !== token) return { error: "Only the host can change the Bogeys.", status: 403 };
    if (!LEVELS[body.level]) return { error: "No such level.", status: 400 };
    const s = body.seat;
    if (s !== undefined && !isBot(g, s)) return { error: "No Bogey there.", status: 400 };
    // mid-game only for a Bogey that just took a seat over and hasn't been given a level yet
    if (g.started && (s === undefined || g.seats[s].level)) return { error: "The game already started.", status: 409 };
    for (const x of s === undefined ? bots(g) : [s]) g.seats[x].level = body.level;
    g.level = body.level; return;   // the last pick is what the next Bogey starts on
  }
  if (a === "boot") {   // host only, lobby: remove a player, no vote (tano 12-25). Like a kick, they can't rejoin this table
    if (g.host !== token) return { error: "Only the host can kick players here.", status: 403 };
    if (g.started) return { error: "The game already started.", status: 409 };
    const s = body.seat;
    if (!R.SEATS.includes(s) || !g.seats[s] || g.seats[s].bot || g.seats[s].token === token) return { error: "No such player.", status: 400 };
    g.banned.push(g.seats[s].token); free(g, s, "kicked"); return;
  }
  // lobby settings: the host can change them before taking a seat too (tano 12-19: Teams / FFA, clock, colors)
  if (a === "rules") {   // host only, in the lobby: switch Teams / Free for all; everyone's Ready resets (tano)
    if (g.host !== token) return { error: "Only the host can change the rules.", status: 403 };
    if (g.started) return { error: "The game already started.", status: 409 };
    const ffa = !!body.ffa;
    if (ffa === !!g.ffa) return;
    g.ffa = ffa; g.ready = {}; if (mine) log(g, mine, ffa ? "ffa" : "teams"); return;
  }
  if (a === "clock") {   // host only, in the lobby: pick the clock; everyone's Ready resets
    if (g.host !== token) return { error: "Only the host can change the clock.", status: 403 };
    if (g.started) return { error: "The game already started.", status: 409 };
    if (!(body.tc in CLOCKS)) return { error: "No such clock.", status: 400 };
    if (body.tc === g.tc) return;
    g.tc = body.tc; g.ready = {}; if (mine) log(g, mine, "clock"); return;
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
    startIfReady(g, now);
    return;
  }
  if (a === "swap") {    // host only, lobby: trade two players' colors (in Teams = move them across teams); Ready resets (tano)
    if (g.host !== token) return { error: "Only the host can swap players.", status: 403 };
    if (g.started) return { error: "The game already started.", status: 409 };
    const x = body.a, y = body.b;
    if (!R.SEATS.includes(x) || !R.SEATS.includes(y) || x === y || !g.seats[x]) return { error: "No such seat.", status: 400 };
    [g.seats[x], g.seats[y]] = [g.seats[y], g.seats[x]];
    [g.seen[x], g.seen[y]] = [g.seen[y], g.seen[x]];
    for (const s of [x, y]) { if (!g.seats[s]) delete g.seats[s]; if (!g.seats[s] || g.seats[s].bot) delete g.seen[s]; }
    g.ready = {}; log(g, y, "swapped"); return;
  }
  if (a === "open") {    // host only: free another player's seat
    const s = body.seat;
    if (g.host !== token) return { error: "Only the host can open a seat.", status: 403 };
    if (!R.SEATS.includes(s) || !g.seats[s] || g.seats[s].bot || s === mine) return { error: "No such seat.", status: 400 };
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
    g.moves.push({ from: m.from, to: m.to }); quietDraw(g); return;
  }
  if (a === "resign") {
    if (!g.started || st.over) return { error: "The game isn't running.", status: 409 };
    if (st.out[mine]) return { error: "You're already out.", status: 409 };
    if (g.kick) return { error: "Wait for the vote to finish.", status: 409 };
    g.moves.push({ resign: mine }); return;
  }
  if (a === "end") {   // every person is out and only Bogeys play on: anyone at the table can end it, nobody wins (tano 12-28)
    if (!g.started || st.over) return { error: "The game isn't running.", status: 409 };
    if (humans(g).some((s) => !st.out[s] && !g.left[s])) return { error: "Someone is still playing.", status: 409 };
    g.over = { result: "draw", why: "ended" }; return;
  }
  if (a === "kick") {
    const t = body.seat;
    if (!g.started || st.over || (g.startAt && now < g.startAt)) return { error: "The game isn't running.", status: 409 };
    if (!R.SEATS.includes(t) || !g.seats[t] || g.seats[t].bot || t === mine) return { error: "No such player.", status: 400 };
    if (st.out[t]) return { error: "They're already out.", status: 409 };
    if (g.kick) return { error: "A vote is already running.", status: 409 };
    if (g.spared[t]) return { error: "They can't be voted on again this game.", status: 409 };
    const need = voters(g, t).length;
    if (need < 2) return { error: "Not enough players to vote.", status: 409 };
    g.kick = { t, yes: { [mine]: 1 }, need, end: now + KICK_MS }; g.kickRes = null; return;
  }
  if (a === "draw") {
    if (!g.started || st.over || (g.startAt && now < g.startAt)) return { error: "The game isn't running.", status: 409 };
    if (st.out[mine]) return { error: "You're already out.", status: 409 };
    if (g.kick) return { error: "A vote is already running.", status: 409 };
    if (g.spared["draw:" + mine]) return { error: "You already offered a draw this game.", status: 409 };
    const who = drawVoters(g, st, mine);
    // no draw offers while a Bogey is playing (tano 12-26): the game ends itself on repeats and long quiet stretches
    if (bots(g).some((s) => !st.out[s])) return { error: "Bogeys don't take draws.", status: 409 };
    if (!who.length) return { error: "No one to offer it to.", status: 409 };
    g.kick = { t: null, draw: mine, who, yes: {}, need: who.length, end: now + KICK_MS }; g.kickRes = null; return;
  }
  if (a === "vote") {
    if (!g.kick) return { error: "The vote is over.", status: 409 };
    if (g.kick.draw) {
      if (!g.kick.who.includes(mine)) return { error: "You're not part of this vote.", status: 403 };
      if (g.kick.yes[mine]) return { error: "You already voted.", status: 409 };
      if (body.on === false) { kickDone(g, "failed", now); return; }
      g.kick.yes[mine] = 1;
      if (g.kick.who.every((s) => g.kick.yes[s])) { g.over = { result: "draw" }; kickDone(g, "drawn", now); }
      return;
    }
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
  if (a === "lobby") {   // host, after a game: everyone back to the lobby with seats kept, so the rules, clock and seats can change (tano)
    if (g.host !== token) return { error: "Only the host can do that.", status: 403 };
    if (!st.over) return { error: "Finish this game first.", status: 409 };
    g.started = false; g.botAt = 0; g.moves = []; g.over = null; g.rematch = {}; g.ready = {}; g.startAt = 0; g.clock = null; g.turnAt = 0; kickNew(g);
    log(g, mine, "lobby"); return;
  }
  if (a === "rematch") {   // everyone at the table votes; when all four seats are filled and in, a new game starts
    if (!st.over) return { error: "Finish this game first.", status: 409 };
    if (body.on === false) delete g.rematch[mine]; else g.rematch[mine] = true;
    if (R.SEATS.every((s) => g.seats[s] && (g.seats[s].bot || g.rematch[s]))) {
      g.moves = []; g.over = null; g.rematch = {}; g.ready = {}; g.first = randSeat(); g.startAt = now + COUNTDOWN_MS; g.started = true; g.log = []; kickNew(g); clockStart(g);
    }
    return;
  }
  return { error: "Unknown action.", status: 400 };
}

// everyone seated and ready (Bogeys always are): 3, 2, 1
function startIfReady(g, now) {
  if (g.started || !R.SEATS.every((s) => g.seats[s] && (g.seats[s].bot || g.ready[s]))) return;
  g.started = true; g.startAt = now + COUNTDOWN_MS; g.first = randSeat(); g.moves = []; g.over = null; g.log = []; kickNew(g); clockStart(g);   // ready lines are done with
}

// ── Bogeys ──
const boardText = (st) => st.turn + st.board.map((r) => r.map((q) => (q ? q.s + q.t : ".")).join("")).join("");
function quietDraw(g) {
  if (g.over || !bots(g).length) return;
  const st = replay(g), h = st.history;
  if (st.over) return;
  const limit = BOGEY_QUIET * R.SEATS.filter((s) => !st.out[s]).length, now = boardText(st);
  let quiet = 0, same = 1;
  for (let i = h.length - 1; i >= 0 && !h[i].cap && h[i].piece !== "p" && !h[i].resign; i--) { quiet++; if (boardText(h[i].prev) === now) same++; }
  if (quiet >= limit || same >= 3) g.over = { result: "draw", why: same >= 3 ? "repeat" : "quiet" };
}
// when the Bogey that is up should move, or 0. They only play while a person is at the table
export function botAt(g, now) {
  if (!g.started || g.kick || !bots(g).length) return 0;
  const st = replay(g);
  if (st.over || !isBot(g, st.turn) || !humans(g).some((s) => isOnline(g, s, now))) return 0;
  return g.botAt || (g.startAt || 0) + BOGEY_MS;
}
function botStep(g, now) {
  const due = botAt(g, now);
  if (!due || now < due) return false;
  const st = replay(g), s = st.turn;
  // once the board is nearly empty everyone plays it out properly: a Rookie that can't finish just shuffles forever
  const left = st.board.flat().filter((q) => q && !q.dead && q.t !== "k").length;
  const mine = levelOf(g, s), level = LEVELS[left <= 10 && mine === "rookie" ? "veteran" : mine];
  let m = null;
  if (Math.random() < level.wild) { const all = R.allLegal(st, s); m = all[Math.floor(Math.random() * all.length)]; }
  if (!m) m = Bot.choose(st, { ...level, last: [...st.history].reverse().find((h) => h.seat === s && h.from) });
  if (!m) return false;
  return !playMove(g, { from: m.from, to: m.to, bot: true }, s, now);
}

// ── chess clock ──
function clockStart(g) {
  const c = CLOCKS[g.tc];
  g.clock = c ? Object.fromEntries(R.SEATS.map((s) => [s, c[0]])) : null;
  g.turnAt = c ? g.startAt : 0;   // the first player's time starts after the 3, 2, 1
}
// time the player to move has used on this turn (0 during the countdown; frozen while a vote to kick runs)
function used(g, now) {
  const t = g.kick ? g.kick.end - KICK_MS : now;
  return Math.max(0, t - g.turnAt);
}
const running = (g, st) => !!(g.clock && g.started && !st.over && g.turnAt);
// who has how much time left, right now; "run" = whose clock is ticking (null = paused / no clock / over)
function clockView(g, st, now) {
  if (!g.clock) return null;
  // Bogeys have no clock (tano 12-26): theirs could never run out, it would only climb with the increment
  const left = { ...g.clock }, run = running(g, st) && !g.kick && !isBot(g, st.turn) ? st.turn : null;   // during the 3, 2, 1 it is already "running" but nothing is used yet
  if (running(g, st) && !isBot(g, st.turn)) left[st.turn] = Math.max(0, left[st.turn] - used(g, now));
  for (const s of bots(g)) left[s] = null;
  return { left, run, wait: run ? Math.max(0, g.turnAt - now) : 0, inc: (CLOCKS[g.tc] || [0, 0])[1] };
}
// out of time: that player is out (stored like a resign). Returns true if anyone flagged
export function flag(g, now) {
  let any = false;
  for (let i = 0; i < 4; i++) {
    const st = replay(g);
    if (!running(g, st) || g.kick) return any;
    const s = st.turn;
    if (isBot(g, s) || g.clock[s] - used(g, now) > 0) return any;
    g.clock[s] = 0; g.moves.push({ resign: s, flag: true }); g.turnAt = now; any = true;
  }
  return any;
}
// when the clock runs out next (for the Cloudflare alarm), or 0
export function flagAt(g) {
  const st = replay(g);
  if (!running(g, st) || g.kick || isBot(g, st.turn)) return 0;
  return g.turnAt + g.clock[st.turn];
}

// one player action. Changes g in place; returns { error, status } if it isn't allowed.
// Around it: run out the clock first (a flagged player can't move any more), then charge the move's time
export function act(g, a, body, token, now) {
  flag(g, now);
  return timed(g, a === "move", () => act0(g, a, body, token, now), now);
}
// a Bogey's move goes through the same clock as anyone's
const playMove = (g, mv, seat, now) => timed(g, true, () => { g.moves.push({ from: mv.from, to: mv.to }); quietDraw(g); }, now);
function timed(g, isMove, fn, now) {
  const before = replay(g);
  const t0 = before.turn, spent = running(g, before) ? used(g, now) : 0, n = g.moves.length, wasStarted = g.started;
  const res = fn();
  if (res && res.error) return res;
  const after = replay(g);
  if (g.clock && g.started) {
    if (isMove && running(g, before) && !isBot(g, t0)) g.clock[t0] = Math.max(0, g.clock[t0] - spent) + CLOCKS[g.tc][1];
    if (after.turn !== t0 || isMove) g.turnAt = Math.max(now + (isMove && isBot(g, t0) ? BOGEY_FLY_MS : 0), g.startAt || 0);
  }
  if (g.moves.length !== n || after.turn !== t0 || !wasStarted) g.botAt = Math.max(now, g.startAt || 0) + BOGEY_MS;   // the next Bogey takes a moment
  return res;
}
