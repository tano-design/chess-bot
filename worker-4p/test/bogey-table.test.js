// Bogeys at an online table (lib/four-table.js): adding, levels, starting, moving, leaving, draws
import assert from "node:assert";
import { makeTable, act, touch, view, botAt, BOGEY_MS } from "../../lib/four-table.js";
const R = globalThis.FourRules;
let now = 1e12; const realNow = Date.now; Date.now = () => now;
const host = "h".repeat(32), friend = "f".repeat(32);
const ok = (g, a, body, tok = host) => { const r = act(g, a, body, tok, now); assert(!(r && r.error), a + ": " + (r && r.error)); };
const no = (g, a, body, tok = host) => assert(act(g, a, body, tok, now)?.error, a + " should fail");

for (const ffa of [false, true]) for (const level of ["rookie", "veteran", "ace"]) {
  const g = makeTable("abcdefgh", host, ffa, "10+5", "standard");
  const open = R.SEATS.filter((s) => !g.seats[s]);
  no(g, "bot", { seat: open[0] }, friend);
  for (const s of open) ok(g, "bot", { seat: s });
  ok(g, "level", { level });
  assert(!g.started);
  ok(g, "ready", {});
  assert(g.started, "three Bogeys + host ready starts the game");
  assert.strictEqual(view(g, host).level, level);
  for (const s of open) assert.strictEqual(view(g, host).seats[s].level, level);
  no(g, "level", { level: "ace" });   // the game is on
  let botMoves = 0;
  for (let i = 0; i < 60; i++) {
    now += 4000; touch(g, host, now);
    const vw = view(g, host);
    if (vw.over) break;
    if (vw.seats[vw.turn].bot) { now += 20000; touch(g, host, now); botMoves++; continue; }
    const st = R.initial(ffa, g.first); let s = st; for (const m of g.moves) s = m.resign ? R.resign(s, m.resign) : R.move(s, R.legal(s, ...m.from).find((x) => x.to + "" === m.to + ""));
    const all = R.allLegal(s, s.turn), m = all[i % all.length];
    ok(g, "move", { from: m.from, to: m.to });
  }
  assert(botMoves > 6 || view(g, host).over, "Bogeys move");
  // Bogeys have no clock; the person's still runs
  if (!view(g, host).over) { const vc = view(g, host).clock; for (const s of open) assert.strictEqual(vc.left[s], null); assert(vc.left[R.SEATS.find((x) => !open.includes(x))] > 0); }
}

// each Bogey keeps its own level
{
  const g = makeTable("abcdefgh", host, "teams", "10+5", "standard");
  const [a, b, c] = R.SEATS.filter((x) => !g.seats[x]);
  ok(g, "bot", { seat: a }); ok(g, "bot", { seat: b });
  ok(g, "level", { seat: a, level: "ace" });
  ok(g, "level", { seat: b, level: "rookie" });
  assert.strictEqual(view(g, host).seats[a].level, "ace");
  assert.strictEqual(view(g, host).seats[b].level, "rookie");
  no(g, "level", { seat: c, level: "ace" });   // no Bogey there
}

// no person around: the Bogeys wait
{
  const g = makeTable("abcdefgh", host, false, "off", "standard");
  const open = R.SEATS.filter((s) => !g.seats[s]);
  for (const s of open) ok(g, "bot", { seat: s });
  no(g, "bot", { seat: R.SEATS.find((s) => !open.includes(s)) });   // never four
  ok(g, "ready", {});
  now += 60000;
  assert.strictEqual(botAt(g, now), 0);
}
// someone leaves mid-game: a Bogey takes the seat; a joiner can take a Bogey's place in the lobby
{
  const g = makeTable("abcdefgh", host, false, "off", "standard");
  const open = R.SEATS.filter((s) => !g.seats[s]);
  for (const s of open) ok(g, "bot", { seat: s });
  ok(g, "claim", { seat: open[0] }, friend);
  assert(!g.seats[open[0]].bot);
  ok(g, "ready", {}); ok(g, "ready", {}, friend);
  assert(g.started);
  now += 5000; touch(g, host, now); touch(g, friend, now);
  no(g, "bot", { seat: open[0] });   // still here
  ok(g, "leave", {}, friend);
  ok(g, "bot", { seat: open[0] });
  assert(g.seats[open[0]].bot);
  assert(view(g, host).seats[open[0]].bot >= 1);
  assert.deepStrictEqual(R.SEATS.filter((s) => g.seats[s].bot).map((s) => g.seats[s].bot).sort(), [1, 2, 3]);   // Bogey-1, 2, 3
}
// the host can remove a player in the lobby, and they can't come back
{
  const g = makeTable("abcdefgh", host, false, "off", "standard");
  const s = R.SEATS.find((x) => !g.seats[x]);
  ok(g, "claim", { seat: s }, friend);
  no(g, "boot", { seat: R.SEATS.find((x) => x !== s && g.seats[x]) }, friend);
  ok(g, "boot", { seat: s });
  assert(!g.seats[s]);
  no(g, "claim", { seat: s }, friend);
  assert(view(g, friend).banned);
}
// no draw offers against Bogeys
{
  const g = makeTable("abcdefgh", host, false, "off", "standard");
  for (const s of R.SEATS.filter((x) => !g.seats[x])) ok(g, "bot", { seat: s });
  ok(g, "ready", {}); now += 5000;
  no(g, "draw", {});
}
// everyone who's a person is out: the Bogeys play on, or someone at the table ends it
for (const ffa of [false, true]) {
  const g = makeTable("abcdefgh", host, ffa, "off", "standard");
  const open = R.SEATS.filter((x) => !g.seats[x]);
  ok(g, "claim", { seat: open[0] }, friend);
  for (const s of open.slice(1)) ok(g, "bot", { seat: s });
  ok(g, "ready", {}); ok(g, "ready", {}, friend); now += 5000;
  no(g, "end", {}); ok(g, "resign", {}); no(g, "end", {});   // the friend still plays
  const over = view(g, host).over;
  if (!over) { ok(g, "resign", {}, friend); if (!view(g, host).over) { ok(g, "end", {}); assert.strictEqual(view(g, host).over.why, "ended"); assert(!view(g, host).over.winner); } }
  no(g, "end", {});
}
// free for all, last two: a stalemate is a draw, not a win
{
  const st = R.initial(true, "S");
  for (const row of st.board) row.fill(null);
  st.out = { N: "mate", E: "mate" };
  const put = (s, t, r, c) => (st.board[r][c] = { s, t, moved: true });
  put("W", "k", 3, 0); put("S", "k", 9, 6); put("S", "q", 5, 2);
  const n = R.move(st, R.legal(st, 5, 2).find((m) => m.to[0] === 4 && m.to[1] === 2));
  assert.strictEqual(n.over && n.over.result, "stalemate");
  assert(!n.over.winners);
}
Date.now = realNow;
console.log("Bogey tables ok");
