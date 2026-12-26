// TANOMATE 4 Player rules (Teams). Pure logic, no DOM. Board 14x14 with 3x3 corners removed.
// Seats in turn order (clockwise from the bottom): S, W, N, E. Teams: S+N vs W+E. A teammate who resigns, runs out of
// time or is kicked is out (grey pieces, skipped); the other plays on alone and the team loses only when both are out.
// Free for all (initial(true)): everyone plays for themselves. A player who is mated, stalemated, resigns or loses
// their king is out: their pieces stay on the board as grey blocks anyone can take, and their turns are skipped.
// Last player left wins.
(function (root) {
  const N = 14, SEATS = ["S", "W", "N", "E"];
  const TEAM = { S: 0, N: 0, W: 1, E: 1 };
  const FWD = { S: [-1, 0], N: [1, 0], W: [0, 1], E: [0, -1] };   // pawn direction
  // pawns promote to a queen on (chess.com rules, tano 2026-12-18): free for all = their 8th rank (the middle line, 6 steps
  // from the start rank); teams = their 11th rank (9 steps)
  const PROMO_STEPS = 6, PROMO_STEPS_TEAMS = 9;
  const onBoard = (r, c) => r >= 0 && r < N && c >= 0 && c < N && !((r < 3 || r > 10) && (c < 3 || c > 10));
  const KN = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
  const DIAG = [[1,1],[1,-1],[-1,1],[-1,-1]], ORTH = [[1,0],[-1,0],[0,1],[0,-1]], ALL = DIAG.concat(ORTH);

  function initial(ffa, first) {   // first: seat that moves first (online games pick one at random); default S
    const b = Array.from({ length: N }, () => Array(N).fill(null));
    const back = "rnbqkbnr", backN = "rnbkqbnr";
    for (let i = 0; i < 8; i++) {
      b[13][3 + i] = { s: "S", t: back[i] };  b[12][3 + i] = { s: "S", t: "p" };
      b[0][3 + i]  = { s: "N", t: backN[i] }; b[1][3 + i]  = { s: "N", t: "p" };
      b[3 + i][0]  = { s: "W", t: backN[i] }; b[3 + i][1]  = { s: "W", t: "p" };
      b[3 + i][13] = { s: "E", t: back[i] };  b[3 + i][12] = { s: "E", t: "p" };
    }
    for (const row of b) for (const p of row) if (p) p.moved = false;
    return { board: b, turn: SEATS.includes(first) ? first : "S", out: {}, over: null, history: [], ffa: !!ffa };
  }
  const clone = (st) => ({ board: st.board.map((r) => r.map((p) => (p ? { ...p } : null))), turn: st.turn, out: { ...st.out }, over: st.over, history: st.history.slice(), ffa: st.ffa });
  // `st` is passed so free for all can treat everyone as an enemy
  let FFA = false;
  const enemy = (a, b) => (FFA ? a !== b : TEAM[a] !== TEAM[b]);
  const takeable = (s, q) => q.s !== s && (q.dead || enemy(s, q.s));   // grey pieces of a player who's out: anyone can take them
  function pawnStartLine(s, r, c) { return s === "S" ? r === 12 : s === "N" ? r === 1 : s === "W" ? c === 1 : c === 12; }
  function pawnSteps(s, r, c) { return s === "S" ? 12 - r : s === "N" ? r - 1 : s === "W" ? c - 1 : 12 - c; }

  // squares attacked by seat `s` (ignoring pins); used for check
  function attacks(st, s, tr, tc) {
    const b = st.board;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const p = b[r][c]; if (!p || p.s !== s) continue;
      const dr = tr - r, dc = tc - c;
      if (p.t === "p") { const [fr, fc] = FWD[s]; if (fr ? (dr === fr && Math.abs(dc) === 1) : (dc === fc && Math.abs(dr) === 1)) return true; continue; }
      if (p.t === "n") { if ((Math.abs(dr) === 1 && Math.abs(dc) === 2) || (Math.abs(dr) === 2 && Math.abs(dc) === 1)) return true; continue; }
      if (p.t === "k") { if (Math.max(Math.abs(dr), Math.abs(dc)) === 1) return true; continue; }
      const diag = Math.abs(dr) === Math.abs(dc) && dr !== 0, orth = (dr === 0) !== (dc === 0);
      if (!((diag && (p.t === "b" || p.t === "q")) || (orth && (p.t === "r" || p.t === "q")))) continue;
      const sr = Math.sign(dr), sc = Math.sign(dc); let rr = r + sr, cc = c + sc, clear = true;
      while (rr !== tr || cc !== tc) { if (!onBoard(rr, cc) || b[rr][cc]) { clear = false; break; } rr += sr; cc += sc; }
      if (clear) return true;
    }
    return false;
  }
  function attackedByEnemy(st, s, r, c) { FFA = !!st.ffa; return SEATS.some((o) => enemy(s, o) && !st.out[o] && attacks(st, o, r, c)); }
  function kingOf(st, s) { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const p = st.board[r][c]; if (p && p.s === s && p.t === "k") return [r, c]; } return null; }
  function inCheck(st, s) { if (st.out[s]) return false; const k = kingOf(st, s); return !!k && attackedByEnemy(st, s, k[0], k[1]); }

  function pseudo(st, r, c) {
    FFA = !!st.ffa;
    const b = st.board, p = b[r][c], out = []; if (!p) return out;
    const add = (tr, tc, extra) => out.push({ from: [r, c], to: [tr, tc], ...extra });
    if (p.t === "p") {
      const [fr, fc] = FWD[p.s];
      const r1 = r + fr, c1 = c + fc;
      if (onBoard(r1, c1) && !b[r1][c1]) {
        add(r1, c1);
        const r2 = r1 + fr, c2 = c1 + fc;
        if (pawnStartLine(p.s, r, c) && onBoard(r2, c2) && !b[r2][c2]) add(r2, c2);
      }
      const side = fr ? [[fr, 1], [fr, -1]] : [[1, fc], [-1, fc]];
      for (const [dr, dc] of side) { const tr = r + dr, tc = c + dc; if (onBoard(tr, tc) && b[tr][tc] && takeable(p.s, b[tr][tc])) add(tr, tc); }
      for (const m of out) if (pawnSteps(p.s, m.to[0], m.to[1]) >= (st.ffa ? PROMO_STEPS : PROMO_STEPS_TEAMS)) m.promo = "q";
      return out;
    }
    if (p.t === "n" || p.t === "k") {
      for (const [dr, dc] of p.t === "n" ? KN : ALL) { const tr = r + dr, tc = c + dc; if (onBoard(tr, tc) && (!b[tr][tc] || takeable(p.s, b[tr][tc]))) add(tr, tc); }
      if (p.t === "k" && !p.moved) castles(st, r, c, add);
      return out;
    }
    const dirs = p.t === "b" ? DIAG : p.t === "r" ? ORTH : ALL;
    for (const [dr, dc] of dirs) {
      let tr = r + dr, tc = c + dc;
      while (onBoard(tr, tc)) { const q = b[tr][tc]; if (q) { if (takeable(p.s, q)) add(tr, tc); break; } add(tr, tc); tr += dr; tc += dc; }
    }
    return out;
  }
  function castles(st, r, c, add) {
    const b = st.board, s = b[r][c].s;
    if (attackedByEnemy(st, s, r, c)) return;
    const horiz = s === "S" || s === "N";
    for (const d of [-1, 1]) {
      // walk to the rook
      let rr = r, cc = c, path = [];
      while (true) { if (horiz) cc += d; else rr += d; if (!onBoard(rr, cc)) { path = null; break; } if (b[rr][cc]) break; path.push([rr, cc]); }
      if (!path) continue;
      const rook = b[rr][cc]; if (!rook || rook.s !== s || rook.t !== "r" || rook.moved) continue;
      const k1 = horiz ? [r, c + d] : [r + d, c], k2 = horiz ? [r, c + 2 * d] : [r + 2 * d, c];
      if (attackedByEnemy(st, s, k1[0], k1[1]) || attackedByEnemy(st, s, k2[0], k2[1])) continue;
      add(k2[0], k2[1], { castle: { rook: [rr, cc], rookTo: k1 } });
    }
  }
  function apply(st, m) {
    const n = clone(st), b = n.board, [fr, fc] = m.from, [tr, tc] = m.to, p = b[fr][fc];
    const cap = b[tr][tc];
    b[tr][tc] = { ...p, moved: true, t: m.promo || p.t }; b[fr][fc] = null;
    if (m.castle) { const [rr, rc] = m.castle.rook, [kr, kc] = m.castle.rookTo; b[kr][kc] = { ...b[rr][rc], moved: true }; b[rr][rc] = null; }
    n.history.push({ seat: st.turn, from: m.from, to: m.to, piece: p.t, cap: cap ? { s: cap.s, t: cap.t } : null, promo: m.promo || null, castle: m.castle ? (Math.abs(m.castle.rook[0] - m.from[0]) + Math.abs(m.castle.rook[1] - m.from[1]) === 3 ? "O-O" : "O-O-O") : null, prev: st });
    return n;
  }
  function legal(st, r, c) {
    const p = st.board[r][c]; if (!p || p.s !== st.turn || st.over || st.out[p.s]) return [];
    return pseudo(st, r, c).filter((m) => !inCheck(apply(st, m), p.s));
  }
  function allLegal(st, s) {
    const save = st.turn; st.turn = s; const out = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const p = st.board[r][c]; if (p && p.s === s) out.push(...legal(st, r, c)); }
    st.turn = save; return out;
  }
  const nextSeat = (st, s) => { let i = SEATS.indexOf(s); do { i = (i + 1) % 4; } while (st.out[SEATS[i]]); return SEATS[i]; };
  // play a move, then pass the turn. Teams: the first player left with no legal moves while in check is mated and
  // their team loses; no legal moves and not in check = stalemate = draw.
  function move(st, m) {
    const victim = st.board[m.to[0]][m.to[1]];
    let n = apply(st, m);
    if (st.ffa) return settleFFA(n, st.turn, victim && victim.t === "k" && !st.out[victim.s] ? victim.s : null);
    n.turn = nextSeat(n, st.turn);
    const win = (loser, result) => { n.over = { result, loser, winners: TEAM[loser] === 0 ? ["W", "E"] : ["S", "N"] }; };
    // a king left in check while two opponents move in a row can be taken: that ends the game
    if (victim && victim.t === "k" && !victim.dead && !st.out[victim.s]) { win(victim.s, "kingtaken"); return n; }
    // checkmate counts the moment it happens, even if it isn't that player's turn yet
    for (const s of SEATS) if (s !== st.turn && enemy(s, st.turn) && inCheck(n, s) && !allLegal(n, s).length) { win(s, "mate"); return n; }
    // the player now up has no moves: mate (in check) or stalemate (draw)
    const s = n.turn;
    if (!allLegal(n, s).length) { if (inCheck(n, s)) win(s, "mate"); else n.over = { result: "stalemate", loser: s }; }
    return n;
  }
  // free for all: knock players out until one is left
  function knockOut(n, s, why) {
    n.out = { ...n.out, [s]: why };
    for (const row of n.board) for (const p of row) if (p && p.s === s) p.dead = true;
  }
  // advanceFrom: pass the turn on from this seat (after a move); null keeps the current player up unless they're out
  function settleFFA(n, advanceFrom, kingLost) {
    if (kingLost) knockOut(n, kingLost, "kingtaken");
    for (const s of SEATS) if (s !== advanceFrom && !n.out[s] && inCheck(n, s) && !allLegal(n, s).length) knockOut(n, s, "mate");
    let left = SEATS.filter((s) => !n.out[s]);
    if (left.length <= 1) { n.over = { result: "ffa", winner: left[0] || advanceFrom, winners: [left[0] || advanceFrom] }; return n; }
    if (advanceFrom || n.out[n.turn]) n.turn = nextSeat(n, advanceFrom || n.turn);
    // whoever is up with no legal moves is out too (mated or stalemated), then the next player is up
    while (left.length > 1 && !allLegal(n, n.turn).length) {
      const s = n.turn;
      // down to the last two, a stalemate is a draw: nobody won (tano 12-26). With more still in, the stuck player is out
      if (left.length === 2 && !inCheck(n, s)) { n.over = { result: "stalemate", loser: s }; return n; }
      knockOut(n, s, inCheck(n, s) ? "mate" : "stalemate");
      left = SEATS.filter((x) => !n.out[x]);
      if (left.length > 1) n.turn = nextSeat(n, s);
    }
    if (left.length === 1) n.over = { result: "ffa", winner: left[0], winners: [left[0]] };
    return n;
  }
  // a player gives up (or runs out of time, or is voted out): they're out and the game goes on.
  // Teams: their teammate plays on alone. Free for all: last player left wins.
  function resign(st, s) {
    const n = clone(st);
    n.history.push({ seat: s, resign: true, prev: st });
    if (!st.ffa) {
      // teams (tano 2026-12-19): the player is out (grey pieces, turns skipped) and their teammate plays on alone;
      // the team only loses once both of them are out
      knockOut(n, s, "resign");
      const mate = SEATS.find((x) => x !== s && TEAM[x] === TEAM[s]);
      if (n.out[mate]) { n.over = { result: "resign", loser: s, winners: TEAM[s] === 0 ? ["W", "E"] : ["S", "N"] }; return n; }
      if (n.turn === s) n.turn = nextSeat(n, s);
      const up = n.turn;
      if (!allLegal(n, up).length) { if (inCheck(n, up)) n.over = { result: "mate", loser: up, winners: TEAM[up] === 0 ? ["W", "E"] : ["S", "N"] }; else n.over = { result: "stalemate", loser: up }; }
      return n;
    }
    knockOut(n, s, "resign");
    return settleFFA(n, n.turn === s ? s : null, null);
  }
  const FILES = "abcdefghijklmn";
  const sqName = ([r, c]) => FILES[c] + (N - r);
  function san(h) {
    if (h.resign) return "resigns";
    if (h.castle) return h.castle;
    const P = h.piece === "p" ? "" : h.piece.toUpperCase();
    return P + sqName(h.from) + (h.cap ? "x" : "-") + sqName(h.to) + (h.promo ? "=Q" : "");
  }
  // callsigns: each table draws its own (Teams: first two name Team A / Team B; free for all: one per seat, S W N E).
  // tano's approved list (2026-12-17, second pass); add names here, server and page both read it
  const CALLSIGNS = ["Merlin", "Nomad", "Spectre", "Echo", "Nova", "Alpha", "Bravo", "Delta", "Sierra", "Tango", "Zulu", "Rogue", "Darkstar", "Wraith", "Comanche", "Blackbird", "Spirit", "Raptor", "Nexus", "Daemon", "Wintermute", "Balalaika", "Vanta", "Lilith"];
  function drawCalls() { const a = CALLSIGNS.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    // designation number 01-99, all four different (tano): "Wraith-03"
    const nums = new Set(); while (nums.size < 4) nums.add(1 + Math.floor(Math.random() * 99));
    return a.slice(0, 4).map((n, i) => n + "-" + String([...nums][i]).padStart(2, "0")); }
  const api = { N, SEATS, TEAM, onBoard, initial, legal, allLegal, move, resign, inCheck, kingOf, sqName, san, clone, CALLSIGNS, drawCalls };
  if (typeof module !== "undefined") module.exports = api;
  root.FourRules = api;   // always on globalThis too: bundlers (wrangler) wrap this file as CommonJS, and lib/four-table.js reads the global
})(typeof globalThis !== "undefined" ? globalThis : this);
