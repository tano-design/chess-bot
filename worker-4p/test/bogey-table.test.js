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
  let botMoves = 0;
  for (let i = 0; i < 60; i++) {
    now += 4000; touch(g, host, now);
    const vw = view(g, host);
    if (vw.over) break;
    if (vw.seats[vw.turn].bot) { now += BOGEY_MS; touch(g, host, now); botMoves++; continue; }
    const st = R.initial(ffa, g.first); let s = st; for (const m of g.moves) s = m.resign ? R.resign(s, m.resign) : R.move(s, R.legal(s, ...m.from).find((x) => x.to + "" === m.to + ""));
    const all = R.allLegal(s, s.turn), m = all[i % all.length];
    ok(g, "move", { from: m.from, to: m.to });
  }
  assert(botMoves > 6 || view(g, host).over, "Bogeys move");
  if (!view(g, host).over) assert(view(g, host).clock.left[open[0]] > 0);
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
  assert.strictEqual(view(g, host).seats[open[0]].bot, true);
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
Date.now = realNow;
console.log("Bogey tables ok");
