// Tunes the Bogeys' position score on self-play games, then checks the new weights beat the old ones.
//   node tools/bogey-train/train.mjs [games per round] [rounds] [match games]
// Each round: the Bogeys play themselves (a few random moves first, so games differ), we note what each position
// looked like and who won, then fit the weights so the score predicts the winner (logistic regression).
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { writeFileSync } from "node:fs";
import os from "node:os";
import "../../public/chess/four-rules.js";
import "../../public/chess/bogey-bot.js";
const R = globalThis.FourRules, B = globalThis.BogeyBot, NF = B.FEATURES.length;
const FIXED = 0;   // the pawn weight stays 1, everything else is measured in pawns

let seed = 1; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

// play one game. weights[team]; returns { winner: 0 | 1 | null, rows, plies }
function play(wA, wB, s, record, nodes) {
  seed = s * 7919 + 13;
  let st = R.initial(false, R.SEATS[s % 4]);
  const rows = [], last = {};
  let quiet = 0, ply = 0;
  for (; ply < 320 && !st.over && quiet < 120; ply++) {
    const seat = R.SEATS.indexOf(st.turn), opening = ply < 8;
    let m;
    if (opening && rnd() < 0.6) { const all = R.allLegal(st, st.turn); m = all[Math.floor(rnd() * all.length)]; }
    else {
      const c = B.choose(st, { weights: seat & 1 ? wB : wA, depth: 3, nodes, random: rnd, slack: 0.15, last: last[seat] });
      m = R.legal(st, c.from[0], c.from[1]).find((x) => x.to[0] === c.to[0] && x.to[1] === c.to[1]);
    }
    const quietMove = !st.board[m.to[0]][m.to[1]];
    quiet = quietMove && st.board[m.from[0]][m.from[1]].t !== "p" ? quiet + 1 : 0;
    last[seat] = m;
    st = R.move(st, m);
    st.history = [];   // don't keep every past board
    // a position worth learning from: nothing was just taken, after the opening
    if (record && ply > 10 && ply % 3 === 0 && quietMove && !st.over) {
      const p = B.fromState(st); B.features(p);
      const x = new Array(NF).fill(0);
      for (let k = 0; k < 4; k++) { if (p.out >> k & 1) continue; const sign = k & 1 ? -1 : 1; for (let i = 0; i < NF; i++) x[i] += sign * p.f[k * NF + i]; }
      // loose pieces count for the side about to move against them, as in evaluate()
      let h = 0; for (let k = 0; k < 4; k++) if ((k & 1) !== (p.turn & 1) && !(p.out >> k & 1)) h += (k & 1 ? -1 : 1) * p.f[k * NF + 10];
      x[10] = h; x[11] = -x[11];
      rows.push([x, p.turn & 1 ? -1 : 1]);
    }
  }
  let winner = null;
  if (st.over && st.over.winners) winner = R.TEAM[st.over.winners[0]];
  else if (!st.over) {   // ran long: call it for a team that is clearly ahead on pieces
    const V = { p: 1, n: 3, b: 3.4, r: 4.8, q: 9, k: 0 };
    let d = 0; for (const row of st.board) for (const q of row) if (q && !q.dead) d += (R.TEAM[q.s] ? -1 : 1) * V[q.t];
    if (Math.abs(d) >= 8) winner = d > 0 ? 0 : 1;
  }
  return { winner, rows, plies: ply };
}

if (!isMainThread) {
  parentPort.on("message", ({ id, a, b, s, record, nodes }) => parentPort.postMessage({ id, ...play(a, b, s, record, nodes) }));
} else {
  const THREADS = Math.max(1, os.cpus().length);
  const workers = Array.from({ length: THREADS }, () => new Worker(new URL(import.meta.url), { workerData: {} }));
  const run = (jobs) => new Promise((done) => {
    const out = new Array(jobs.length); let next = 0, got = 0;
    const feed = (w) => { if (next < jobs.length) w.postMessage({ id: next, ...jobs[next++] }); };
    for (const w of workers) {
      w.removeAllListeners("message");
      w.on("message", (r) => { out[r.id] = r; if (++got === jobs.length) done(out); else feed(w); });
      feed(w);
    }
  });
  const [GAMES = 1500, ROUNDS = 3, MATCH = 400] = process.argv.slice(2).map(Number);
  const start = B.WEIGHTS.slice(), t0 = Date.now();
  let w = start.slice(); const data = [];

  function fit(prior) {
    const k = 0.35;   // how many points of score make a clear edge
    const v = prior.slice(), m = new Array(NF).fill(0), s = new Array(NF).fill(0);
    for (let it = 1; it <= 600; it++) {
      const g = new Array(NF).fill(0); let loss = 0;
      for (const [x, y] of data) {
        let e = 0; for (let i = 0; i < NF; i++) e += v[i] * x[i];
        const q = 1 / (1 + Math.exp(-k * e)), d = q - y;
        loss -= y * Math.log(q + 1e-9) + (1 - y) * Math.log(1 - q + 1e-9);
        for (let i = 0; i < NF; i++) g[i] += d * k * x[i];
      }
      for (let i = 0; i < NF; i++) {
        if (i === FIXED) continue;
        const gi = g[i] / data.length + 0.002 * (v[i] - prior[i]) / Math.max(0.1, Math.abs(prior[i])) ** 2 * Math.max(0.1, Math.abs(prior[i]));   // stay near sense
        m[i] = 0.9 * m[i] + 0.1 * gi; s[i] = 0.999 * s[i] + 0.001 * gi * gi;
        v[i] -= 0.02 * Math.max(0.05, Math.abs(prior[i])) * (m[i] / (1 - 0.9 ** it)) / (Math.sqrt(s[i] / (1 - 0.999 ** it)) + 1e-8);
        // keep each weight on its side of zero and within reason
        v[i] = prior[i] > 0 ? Math.min(prior[i] * 2.5, Math.max(prior[i] * 0.3, v[i])) : Math.max(prior[i] * 2.5, Math.min(prior[i] * 0.3, v[i]));
      }
      if (it % 200 === 0) console.log("  fit", it, "loss", (loss / data.length).toFixed(4));
    }
    return v.map((x) => Math.round(x * 1000) / 1000);
  }
  // new against old, each pair of games from the same start with the sides swapped
  async function match(a, b, games, base) {
    const res = await run(Array.from({ length: games }, (_, i) => ({ a: i & 1 ? b : a, b: i & 1 ? a : b, s: base + (i >> 1), record: false, nodes: 4000 })));
    let win = 0, loss = 0, draw = 0;
    res.forEach((r, i) => { if (r.winner === null) draw++; else if (r.winner === (i & 1)) win++; else loss++; });
    return { win, loss, draw, score: (win + draw / 2) / games };
  }

  for (let round = 1; round <= ROUNDS; round++) {
    const res = await run(Array.from({ length: GAMES }, (_, i) => ({ a: w, b: w, s: round * 100000 + i, record: true, nodes: 2500 })));
    let dec = 0, plies = 0;
    for (const r of res) { plies += r.plies; if (r.winner === null) continue; dec++; for (const [x] of r.rows) data.push([x, r.winner === 0 ? 1 : 0]); }
    console.log(`round ${round}: ${GAMES} games, ${dec} had a winner, ${(plies / GAMES).toFixed(0)} moves each, ${data.length} positions, ${((Date.now() - t0) / 60000).toFixed(1)} min`);
    const fitted = fit(start);
    const vs = await match(fitted, w, MATCH, round * 900000);
    console.log("  fitted vs current:", JSON.stringify(vs));
    if (vs.score > 0.5) w = fitted;
    console.log("  weights:", JSON.stringify(w));
    writeFileSync(new URL("./weights.json", import.meta.url), JSON.stringify(Object.fromEntries(B.FEATURES.map((f, i) => [f, w[i]])), null, 1) + "\n");
  }
  const final = await match(w, start, MATCH * 2, 5000000);
  console.log("final vs hand set weights:", JSON.stringify(final), `total ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  process.exit(0);
}
