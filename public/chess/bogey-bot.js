// TANOMATE Bogeys: the bot that plays a seat on the 14x14 4 Player board. Pure logic, no DOM.
// Stockfish only knows 8x8 two player chess, so this is its own small engine: alpha-beta search that looks a few
// turns ahead, with a position score whose weights were tuned on self-play games (tools/bogey-train).
// Teams: your team maximizes, the other minimizes. Free for all: the Bogey assumes everyone is against it.
// Its move generator is a fast copy of four-rules.js; test/bogey.test.js checks the two agree move for move.
// Used by the page (in a Web Worker, local games) and by the game server (online games).
(function (root) {
  const N = 14, SEATS = ["S", "W", "N", "E"];
  const P = 1, KN = 2, B = 3, R = 4, Q = 5, K = 6, DEAD = 32, OFF = -1;
  const TYPE = { p: P, n: KN, b: B, r: R, q: Q, k: K }, LETTER = " pnbrqk";
  const ON = new Uint8Array(196);
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!((r < 3 || r > 10) && (c < 3 || c > 10))) ON[r * N + c] = 1;
  const FWD = [[-1, 0], [0, 1], [1, 0], [0, -1]];   // S W N E pawn direction
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  const step = (s, dr, dc) => { const r = (s / N | 0) + dr, c = s % N + dc; return r >= 0 && r < N && c >= 0 && c < N && ON[r * N + c] ? r * N + c : OFF; };
  const RAYS = [], JUMPS = [], NEAR = [], PCAP = [[], [], [], []], PSTEPS = [[], [], [], []], PSTART = [[], [], [], []], CENTER = new Float32Array(196);
  for (let s = 0; s < 196; s++) {
    const r = s / N | 0, c = s % N;
    RAYS[s] = DIAG.concat(ORTH).map(([dr, dc]) => { const a = []; let t = step(s, dr, dc); while (t !== OFF) { a.push(t); t = step(t, dr, dc); } return a; });   // 0-3 diagonal, 4-7 straight
    JUMPS[s] = KNIGHT.map(([dr, dc]) => step(s, dr, dc)).filter((t) => t !== OFF);
    NEAR[s] = DIAG.concat(ORTH).map(([dr, dc]) => step(s, dr, dc)).filter((t) => t !== OFF);
    for (let p = 0; p < 4; p++) {
      const [fr, fc] = FWD[p];
      PCAP[p][s] = (fr ? [[fr, 1], [fr, -1]] : [[1, fc], [-1, fc]]).map(([dr, dc]) => step(s, dr, dc)).filter((t) => t !== OFF);
      PSTEPS[p][s] = p === 0 ? 12 - r : p === 2 ? r - 1 : p === 1 ? c - 1 : 12 - c;
      PSTART[p][s] = p === 0 ? r === 12 : p === 2 ? r === 1 : p === 1 ? c === 1 : c === 12;
    }
    CENTER[s] = Math.max(0, 1 - Math.max(Math.abs(r - 6.5), Math.abs(c - 6.5)) / 6.5);
  }

  // ── position score ──
  // one number per feature per seat. The score is the weighted sum, so the trainer can fit the weights to game results
  const FEATURES = ["pawn", "knight", "bishop", "rook", "queen", "mobility", "center", "advance", "kingShield", "kingDanger", "hanging", "threat", "undeveloped", "check"];
  const WEIGHTS = [1.0, 1.0, 1.34, 1.77, 5.8, 0.057, 0.036, 0.338, 0.036, -0.256, -0.4, 0.375, -0.036, -0.68];   // fitted by tools/bogey-train (6000 self-play games)
  const NF = FEATURES.length, VAL = [0, 1, 3, 3.4, 4.8, 9, 40];

  function newPos() {
    return { b: new Int8Array(196), moved: new Uint8Array(196), king: [OFF, OFF, OFF, OFF], turn: 0, out: 0, ffa: false,
      att: [new Uint8Array(196), new Uint8Array(196), new Uint8Array(196), new Uint8Array(196)], low: [new Float32Array(196), new Float32Array(196), new Float32Array(196), new Float32Array(196)],
      f: new Float64Array(4 * NF) };
  }
  function fromState(st) {   // a four-rules.js state
    const p = newPos();
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const q = st.board[r][c]; if (!q) continue;
      const s = SEATS.indexOf(q.s), i = r * N + c;
      p.b[i] = s * 8 + TYPE[q.t] + (q.dead ? DEAD : 0); p.moved[i] = q.moved ? 1 : 0;
      if (q.t === "k") p.king[s] = i;
    }
    p.turn = SEATS.indexOf(st.turn); p.ffa = !!st.ffa;
    for (let s = 0; s < 4; s++) if (st.out[SEATS[s]]) p.out |= 1 << s;
    return p;
  }
  const enemy = (p, a, b) => (p.ffa ? a !== b : (a & 1) !== (b & 1));
  const takeable = (p, s, q) => (q >> 3 & 3) !== s && ((q & DEAD) !== 0 || enemy(p, s, q >> 3 & 3));

  // is `sq` attacked by any live enemy of seat s? (looks outward from the square)
  function attacked(p, s, sq) {
    const b = p.b;
    const foe = (q) => q > 0 && !(q & DEAD) && enemy(p, s, q >> 3) && !(p.out >> (q >> 3) & 1);
    const rays = RAYS[sq];
    for (let d = 0; d < 8; d++) {
      const ray = rays[d];
      for (let i = 0; i < ray.length; i++) {
        const q = b[ray[i]]; if (!q) continue;
        if (foe(q)) { const t = q & 7; if (t === Q || t === (d < 4 ? B : R) || (t === K && i === 0)) return true; }
        break;
      }
    }
    for (const t of JUMPS[sq]) { const q = b[t]; if (foe(q) && (q & 7) === KN) return true; }
    // enemy pawns that capture onto sq
    for (const t of NEAR[sq]) { const q = b[t]; if (foe(q) && (q & 7) === P && PCAP[q >> 3][t].includes(sq)) return true; }
    return false;
  }
  const inCheck = (p, s) => !(p.out >> s & 1) && p.king[s] !== OFF && attacked(p, s, p.king[s]);

  // moves are ints: from | to << 8 | promo << 16 | castle direction index << 17
  const CASTLE = 1 << 17;
  function pseudo(p, s, list, capturesOnly) {
    const b = p.b, promoAt = p.ffa ? 6 : 9;
    for (let from = 0; from < 196; from++) {
      const pc = b[from]; if (pc <= 0 || pc & DEAD || (pc >> 3) !== s) continue;
      const t = pc & 7;
      const add = (to) => list.push(from | to << 8);
      if (t === P) {
        const [fr, fc] = FWD[s], one = step(from, fr, fc), promo = (to) => (PSTEPS[s][to] >= promoAt ? 1 << 16 : 0);
        if (one !== OFF && !b[one]) {
          if (!capturesOnly || promo(one)) list.push(from | one << 8 | promo(one));
          if (!capturesOnly && PSTART[s][from]) { const two = step(one, fr, fc); if (two !== OFF && !b[two]) list.push(from | two << 8 | promo(two)); }
        }
        for (const to of PCAP[s][from]) if (b[to] && takeable(p, s, b[to])) list.push(from | to << 8 | promo(to));
      } else if (t === KN || t === K) {
        for (const to of t === KN ? JUMPS[from] : NEAR[from]) if (b[to] ? takeable(p, s, b[to]) : !capturesOnly) add(to);
        if (t === K && !p.moved[from] && !capturesOnly) castles(p, s, from, list);
      } else {
        for (let d = t === R ? 4 : 0; d < (t === B ? 4 : 8); d++) {
          for (const to of RAYS[from][d]) {
            if (b[to]) { if (takeable(p, s, b[to])) add(to); break; }
            if (!capturesOnly) add(to);
          }
        }
      }
    }
    return list;
  }
  function castles(p, s, from, list) {
    if (attacked(p, s, from)) return;
    const horiz = !(s & 1);
    for (const d of [-1, 1]) {
      const dr = horiz ? 0 : d, dc = horiz ? d : 0;
      let t = step(from, dr, dc);
      while (t !== OFF && !p.b[t]) t = step(t, dr, dc);
      if (t === OFF) continue;
      const rook = p.b[t]; if (rook !== s * 8 + R || p.moved[t]) continue;
      const k1 = step(from, dr, dc), k2 = k1 === OFF ? OFF : step(k1, dr, dc);
      if (k2 === OFF || attacked(p, s, k1) || attacked(p, s, k2)) continue;
      list.push(from | k2 << 8 | CASTLE | (d > 0 ? 1 << 18 : 0));
    }
  }
  function rookSquare(p, from, to) {   // the rook that castles with this king move
    const d = to - from > 0 ? (Math.abs(to - from) >= N ? N : 1) : (Math.abs(to - from) >= N ? -N : -1);
    let t = from + d; while (!p.b[t] || t === to) t += d;
    return [t, from + d];
  }

  // make a move on the board; returns what undo needs. The turn is not passed here
  function make(p, m) {
    const from = m & 255, to = m >> 8 & 255, b = p.b, pc = b[from], cap = b[to], s = pc >> 3 & 3;
    const u = [from, to, pc, cap, p.moved[from], p.moved[to], p.out, -1, -1, 0];
    let rk = null;
    if (m & CASTLE) rk = rookSquare(p, from, to);
    b[to] = m & 1 << 16 ? s * 8 + Q : pc; b[from] = 0; p.moved[to] = 1;
    if ((pc & 7) === K) p.king[s] = to;
    if (cap && (cap & 7) === K && !(cap & DEAD)) p.king[cap >> 3] = OFF;
    if (rk) { const [a, z] = rk; u[7] = a; u[8] = z; u[9] = p.moved[a]; b[z] = b[a]; b[a] = 0; p.moved[z] = 1; }
    return u;
  }
  function unmake(p, u) {
    const [from, to, pc, cap, mf, mt, out, a, z, ma] = u, b = p.b;
    if (a >= 0) { b[a] = b[z]; b[z] = 0; p.moved[a] = ma; p.moved[z] = 0; }
    b[from] = pc; b[to] = cap; p.moved[from] = mf; p.moved[to] = mt; p.out = out;
    if ((pc & 7) === K) p.king[pc >> 3 & 3] = from;
    if (cap && (cap & 7) === K && !(cap & DEAD)) p.king[cap >> 3] = to;
  }
  function legalMoves(p, s, capturesOnly) {
    const out = [];
    for (const m of pseudo(p, s, [], capturesOnly)) {
      const u = make(p, m);
      if (!inCheck(p, s)) out.push(m);
      unmake(p, u);
    }
    return out;
  }
  function nextSeat(p, s) { let i = s; do { i = (i + 1) & 3; } while (p.out >> i & 1); return i; }

  // fill p.f (4 seats x features) from the board
  function features(p) {
    const b = p.b, f = p.f, att = p.att, low = p.low;
    f.fill(0);
    for (let s = 0; s < 4; s++) { att[s].fill(0); low[s].fill(99); }
    let s = 0, val = 0;
    const hit = (to) => { att[s][to]++; if (val < low[s][to]) low[s][to] = val; };
    for (let sq = 0; sq < 196; sq++) {
      const pc = b[sq]; if (pc <= 0 || pc & DEAD) continue;
      s = pc >> 3; if (p.out >> s & 1) continue;
      const t = pc & 7, base = s * NF; val = VAL[t];
      if (t < K) f[base + t - 1] += 1;
      if (t === P) { for (const to of PCAP[s][sq]) hit(to); const adv = PSTEPS[s][sq] / (p.ffa ? 6 : 9); f[base + 7] += adv * adv; continue; }
      if (t === KN) { for (const to of JUMPS[sq]) { hit(to); if (!b[to] || takeable(p, s, b[to])) f[base + 5]++; } }
      else if (t === K) { for (const to of NEAR[sq]) { hit(to); if (b[to] > 0 && !(b[to] & DEAD) && (b[to] >> 3) === s) f[base + 8]++; } continue; }
      else {
        for (let d = t === R ? 4 : 0; d < (t === B ? 4 : 8); d++) for (const to of RAYS[sq][d]) {
          hit(to);
          if (!b[to]) { if (t !== Q) f[base + 5]++; continue; }
          if (t !== Q && takeable(p, s, b[to])) f[base + 5]++;
          break;
        }
      }
      if (t === KN || t === B) { f[base + 6] += CENTER[sq]; if (!p.moved[sq]) f[base + 12]++; }
    }
    // pressure on kings, loose pieces
    for (let v = 0; v < 4; v++) {
      if (p.out >> v & 1) continue;
      const k = p.king[v];
      if (k !== OFF) {
        let danger = 0;
        for (const sq of NEAR[k]) for (let o = 0; o < 4; o++) if (enemy(p, v, o)) danger += att[o][sq];
        f[v * NF + 9] = danger;
        for (let o = 0; o < 4; o++) if (enemy(p, v, o) && att[o][k]) { f[v * NF + 13] = 1; break; }
      }
    }
    for (let sq = 0; sq < 196; sq++) {
      const pc = b[sq]; if (pc <= 0 || pc & DEAD) continue;
      const v = pc >> 3, t = pc & 7; if (t === K || p.out >> v & 1) continue;
      let foes = 0, friends = 0, cheapest = 99;
      for (let o = 0; o < 4; o++) { if (enemy(p, v, o)) { foes += att[o][sq]; cheapest = Math.min(cheapest, low[o][sq]); } else friends += att[o][sq]; }
      if (!foes) continue;
      const loss = !friends ? VAL[t] : cheapest < VAL[t] ? VAL[t] - cheapest : 0;
      if (loss > 0) { f[v * NF + 10] += loss / 3; f[v * NF + 11] += 1; }
    }
    return f;
  }
  // Finishing: a side left with next to nothing. The position score alone can't see how to finish (and rewards checking
  // for its own sake, so a Bogey would check forever), so hunt that king instead: take away its squares, push it away
  // from the middle, bring our own king up, and run the pawns
  const PIECE_WORTH = [1, 3, 3, 5, 9];
  const strength = (p, s) => (p.out >> s & 1 ? 0 : PIECE_WORTH.reduce((v, x, i) => v + x * p.f[s * NF + i], 0));
  function mopUp(p) {
    const f = p.f, pen = [0, 0, 0, 0];
    let any = false;
    for (let v = 0; v < 4; v++) {
      const k = p.king[v];
      if (p.out >> v & 1 || k === OFF) continue;
      let mine = 0, theirs = 0;
      for (let o = 0; o < 4; o++) { const x = strength(p, o); if (enemy(p, v, o)) theirs = p.ffa ? Math.max(theirs, x) : theirs + x; else mine += x; }
      if (strength(p, v) > 3.5 || theirs - mine < 5) continue;
      any = true; f[v * NF + 13] = 0;   // checking a bare king is worth nothing by itself
      let safe = 0;
      for (const sq of NEAR[k]) {
        const q = p.b[sq];
        if (q && !(q & DEAD) && q >> 3 === v) continue;
        let hit = false;
        for (let o = 0; o < 4; o++) if (enemy(p, v, o) && p.att[o][sq]) { hit = true; break; }
        if (!hit) safe++;
      }
      let near = 13;
      for (let o = 0; o < 4; o++) { const e = p.king[o]; if (e !== OFF && !(p.out >> o & 1) && enemy(p, v, o)) near = Math.min(near, Math.max(Math.abs((e / N | 0) - (k / N | 0)), Math.abs(e % N - k % N))); }
      pen[v] = 0.5 * (8 - safe) + 0.45 * Math.max(Math.abs((k / N | 0) - 6.5), Math.abs(k % N - 6.5)) + 0.3 * (13 - near);
    }
    if (any) for (let s = 0; s < 4; s++) f[s * NF + 7] *= 5;   // queen the pawns
    return pen;
  }
  function seatScore(p, w, s) { let v = 0; const f = p.f, base = s * NF; for (let i = 0; i < NF; i++) if (i !== 11) v += w[i] * f[base + i]; return v; }
  // score from `me`'s point of view. "threat" is the mirror of "hanging": what the other side has loose
  function evaluate(p, w, me) {
    features(p);
    const f = p.f, pen = mopUp(p);
    if (!p.ffa) {
      let v = 0;
      for (let s = 0; s < 4; s++) {
        const sign = (s & 1) === (me & 1) ? 1 : -1;
        if (p.out >> s & 1) continue;
        v += sign * (seatScore(p, w, s) - pen[s]) - sign * w[11] * f[s * NF + 11];
        // loose pieces matter most for whoever is about to move against them
        if ((s & 1) !== (p.turn & 1)) v += sign * w[10] * f[s * NF + 10];
      }
      return v;
    }
    let mine = seatScore(p, w, me) - pen[me], max = -1e9, sum = 0, n = 0;
    for (let s = 0; s < 4; s++) { if (s === me || p.out >> s & 1) continue; const v = seatScore(p, w, s) - pen[s]; max = Math.max(max, v); sum += v; n++; }
    return n ? mine - (max + sum / n) / 2 : mine;
  }

  // ── search ──
  const WIN = 10000;
  function search(p, opts) {
    const me = p.turn, w = opts.weights || WEIGHTS, maxDepth = opts.depth || 4, budget = opts.nodes || 20000;
    const deadline = opts.ms ? Date.now() + opts.ms : 0;
    const ally = (s) => (p.ffa ? s === me : (s & 1) === (me & 1));
    const killers = [];
    let nodes = 0, stop = false;
    const score = (m, ply) => {
      const to = m >> 8 & 255, cap = p.b[to];
      if (cap) return 1000 + (cap & DEAD ? 0.5 : VAL[cap & 7]) * 10 - VAL[p.b[m & 255] & 7];
      return m & 1 << 16 ? 900 : killers[ply] === m ? 800 : 0;
    };
    const order = (list, ply) => list.map((m) => [score(m, ply), m]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    function over() {
      if (stop) return true;
      if (nodes > budget || (deadline && (nodes & 255) === 0 && Date.now() > deadline)) stop = true;
      return stop;
    }
    // captures only, until the board is quiet
    function quiesce(alpha, beta, turn, q) {
      nodes++;
      const save = p.turn; p.turn = turn;
      const stand = evaluate(p, w, me);
      p.turn = save;
      const maxing = ally(turn);
      if (q <= 0 || over()) return stand;
      if (maxing) { if (stand >= beta) return stand; alpha = Math.max(alpha, stand); } else { if (stand <= alpha) return stand; beta = Math.min(beta, stand); }
      let best = stand;
      for (const m of order(pseudo(p, turn, [], true), 99)) {
        const cap = p.b[m >> 8 & 255];
        if (cap & DEAD) continue;   // grey pieces can wait
        const u = make(p, m);
        if (inCheck(p, turn)) { unmake(p, u); continue; }
        let v;
        if (cap && (cap & 7) === K) v = kingGone(cap >> 3, 0);
        else v = quiesce(alpha, beta, nextSeat(p, turn), q - 1);
        unmake(p, u);
        if (maxing) { if (v > best) best = v; alpha = Math.max(alpha, v); } else { if (v < best) best = v; beta = Math.min(beta, v); }
        if (alpha >= beta) break;
      }
      return best;
    }
    // a king was taken. Teams: game over. Free for all: that player is out
    function kingGone(victim, ply) {
      if (!p.ffa) return ally(victim) ? -(WIN - ply) : WIN - ply;
      if (victim === me) return -(WIN - ply);
      const out = p.out; p.out |= 1 << victim;
      const v = evaluate(p, w, me) + 25;
      p.out = out;
      return v;
    }
    function node(depth, alpha, beta, turn, ply) {
      if (depth <= 0) return quiesce(alpha, beta, turn, 3);
      nodes++;
      if (over()) return 0;
      const maxing = ally(turn);
      let best = maxing ? -Infinity : Infinity, any = false;
      const saveTurn = p.turn; p.turn = turn;
      const moves = order(pseudo(p, turn, [], false), ply);
      p.turn = saveTurn;
      for (const m of moves) {
        const cap = p.b[m >> 8 & 255];
        const u = make(p, m);
        if (inCheck(p, turn)) { unmake(p, u); continue; }
        any = true;
        const v = cap && (cap & 7) === K && !(cap & DEAD) ? kingGone(cap >> 3, ply) : node(depth - 1, alpha, beta, nextSeat(p, turn), ply + 1);
        unmake(p, u);
        if (stop) return 0;
        if (maxing) { if (v > best) best = v; alpha = Math.max(alpha, v); } else { if (v < best) best = v; beta = Math.min(beta, v); }
        if (alpha >= beta) { if (!cap) killers[ply] = m; break; }
      }
      if (any) return best;
      const check = inCheck(p, turn);
      if (!p.ffa) return !check ? 0 : maxing ? -(WIN - ply) : WIN - ply;
      if (turn === me) return -(WIN - ply);
      const out = p.out; p.out |= 1 << turn;
      const v = node(depth - 1, alpha, beta, nextSeat(p, turn), ply + 1) + 25;
      p.out = out;
      return v;
    }

    let moves = order(opts.moves || legalMoves(p, me, false), 0);
    if (!moves.length) return null;
    let result = { move: moves[0], value: 0, depth: 0, scores: null };
    for (let depth = 1; depth <= maxDepth; depth++) {
      const scores = [];
      let alpha = -Infinity;
      for (const m of moves) {
        const cap = p.b[m >> 8 & 255];
        const u = make(p, m);
        // a little slack under the best so far, so near equal moves still get a true score to pick from
        const extra = opts.bonus ? opts.bonus(m) : 0;
        const floor = alpha - (opts.slack || 0) - extra;
        const v = cap && (cap & 7) === K && !(cap & DEAD) ? kingGone(cap >> 3, 0) : node(depth - 1, floor, Infinity, nextSeat(p, me), 1);
        unmake(p, u);
        if (stop) break;
        scores.push([v + extra, m, v > floor]);
        if (v + extra > alpha) alpha = v + extra;
      }
      if (scores.length) {
        scores.sort((a, b) => b[0] - a[0] || b[2] - a[2]);
        // a half finished depth still counts if it already looked at last depth's best move (it goes first)
        result = { move: scores[0][1], value: scores[0][0], depth, scores };
      }
      if (stop || Math.abs(result.value) > WIN / 2) break;
      moves = [result.move].concat(moves.filter((m) => m !== result.move));
    }
    result.nodes = nodes;
    return result;
  }

  const rc = (i) => [i / N | 0, i % N];
  const boardKey = (b, turn) => String.fromCharCode.apply(null, b.map((x) => x + 1)) + turn;
  // every position this game has been in, and how often
  function seenPositions(st) {
    const seen = new Map();
    for (const h of (st.history || []).slice(-120)) { if (!h.prev) continue; const q = fromState(h.prev), k = boardKey(q.b, q.turn); seen.set(k, (seen.get(k) || 0) + 1); }
    return seen;
  }
  // moves since anything was taken or a pawn moved
  function quietFor(st) { const h = st.history || []; let n = 0; while (n < h.length) { const x = h[h.length - 1 - n]; if (x.cap || x.piece === "p" || x.resign) break; n++; } return n; }
  // pick a move for whoever is up in a four-rules.js state. Returns { from, to } (four-rules squares) or null.
  // opts.seen: the last squares this seat moved, so it doesn't shuffle a piece back and forth
  function choose(st, opts = {}) {
    const Rules = root.FourRules;
    const p = fromState(st), me = p.turn, rand = opts.random || Math.random;
    let moves = legalMoves(p, me, false);
    if (!moves.length) return null;
    // the rules decide the moment a move is made: take a win on the spot, never hand over a stalemate draw while ahead
    if (Rules) {
      const ahead = evaluate(p, opts.weights || WEIGHTS, me) > -3, keep = [];
      for (const m of moves) {
        const from = rc(m & 255), to = rc(m >> 8 & 255);
        const mv = Rules.legal(st, from[0], from[1]).find((x) => x.to[0] === to[0] && x.to[1] === to[1]);
        if (!mv) continue;
        const next = Rules.move(st, mv);
        if (next.over && (next.over.winners || []).includes(SEATS[me])) return { from, to };
        if (next.over && next.over.result === "stalemate" && ahead) continue;
        keep.push(m);
      }
      if (keep.length) moves = keep;
    }
    // when ahead, never walk back into a position the game has already had, and after a while of nothing happening,
    // lean on the pawns: a winning Bogey has to get somewhere
    const lead = evaluate(p, opts.weights || WEIGHTS, me);
    let bonus = null;
    if (lead > 1) {
      const seen = seenPositions(st);
      if (seen.size) {
        const fresh = moves.filter((m) => { const u = make(p, m), k = boardKey(p.b, nextSeat(p, me)); unmake(p, u); return !seen.has(k); });
        if (fresh.length) moves = fresh;
      }
      const quiet = quietFor(st);
      if (quiet >= 8) bonus = (m) => ((p.b[m & 255] & 7) === P ? Math.min(3, quiet / 12) : 0);
    }
    // few pieces left: each turn is cheap to search, so look a full round further
    let depth = opts.depth || 4, nodes = opts.nodes || 20000, left = 0;
    for (let i = 0; i < 196; i++) { const q = p.b[i]; if (q > 0 && !(q & DEAD) && (q & 7) !== K) left++; }
    if (left <= 10) { depth += 2; nodes *= 2; }
    const slack = opts.slack === undefined ? 0.15 : opts.slack;
    const res = search(p, { ...opts, moves, slack, depth, nodes, bonus });
    let pick = res.move;
    if (res.scores) {
      // among moves about as good as the best one, pick one at random (no two games alike), skipping undoing our last move
      const back = opts.last ? opts.last.to[0] * N + opts.last.to[1] | (opts.last.from[0] * N + opts.last.from[1]) << 8 : -1;
      const near = res.scores.filter((s) => s[2] && s[0] >= res.value - slack);
      const fresh = near.filter((s) => (s[1] & 0xffff) !== back);
      const from = fresh.length ? fresh : near;
      if (from.length) pick = from[Math.floor(rand() * from.length)][1];
    }
    return { from: rc(pick & 255), to: rc(pick >> 8 & 255), value: res.value, depth: res.depth, nodes: res.nodes };
  }
  // how a seat thinks it is doing (used for draw offers): its score from its own side
  function judge(st, seat, weights) { const p = fromState(st); return evaluate(p, weights || WEIGHTS, SEATS.indexOf(seat)); }

  const api = { choose, judge, search, fromState, legalMoves, features, evaluate, FEATURES, WEIGHTS, LETTER };
  if (typeof module !== "undefined") module.exports = api;
  root.BogeyBot = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
