// The Bogey engine has its own fast move generator: it must agree with four-rules.js move for move
import assert from "node:assert";
import "../../public/chess/four-rules.js";
import "../../public/chess/bogey-bot.js";
const R = globalThis.FourRules, B = globalThis.BogeyBot;
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
let checked = 0;
for (let g = 0; g < 60; g++) {
  let st = R.initial(g % 2 === 1, R.SEATS[g % 4]);
  for (let ply = 0; ply < 250 && !st.over; ply++) {
    const p = B.fromState(st), seat = R.SEATS.indexOf(st.turn);
    const theirs = R.allLegal(st, st.turn).map((m) => (m.from[0] * 14 + m.from[1]) + ">" + (m.to[0] * 14 + m.to[1])).sort();
    const ours = B.legalMoves(p, seat).map((m) => (m & 255) + ">" + (m >> 8 & 255)).sort();
    assert.deepStrictEqual(ours, theirs, `game ${g} ply ${ply} ${st.turn}`);
    checked++;
    if (rnd() < 0.004) { st = R.resign(st, st.turn); continue; }
    const all = R.allLegal(st, st.turn);
    const caps = all.filter((m) => st.board[m.to[0]][m.to[1]] || m.castle);
    const from = caps.length && rnd() < 0.7 ? caps : all;
    st = R.move(st, from[Math.floor(rnd() * from.length)]);
  }
}
// it plays a legal move in both modes
for (const ffa of [false, true]) {
  const st = R.initial(ffa, "S"), m = B.choose(st, { nodes: 3000 });
  assert(R.legal(st, m.from[0], m.from[1]).some((x) => x.to[0] === m.to[0] && x.to[1] === m.to[1]));
}
console.log("bogey engine agrees with four-rules on", checked, "positions");
