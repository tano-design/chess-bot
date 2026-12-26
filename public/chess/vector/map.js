/* Vector Intercept: the ground map. A new sector is drawn from a seed: coast, river, districts, parcels, roads, one airfield.
 * makeSector(seed, W, H) returns the geometry; paintSector(ctx, sector, colors) draws it once onto an offscreen canvas. */
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// look: coast = how much of the width is water (below 0 = inland), wood = share of outer districts left as woodland, lots = street spacing
function makeSector(seed, W, H, { coast: wet = .16, wood = .42, lots = 1 } = {}) {
  const R = rng(seed), rnd = (a, b) => a + R() * (b - a);
  // coast: a wandering line down one side
  const side = R() < .5 ? 1 : -1, base = W * (wet + rnd(-.03, .03)), p1 = rnd(0, 6), p2 = rnd(0, 6), coast = [];
  for (let i = 0; i <= 90; i++) {
    const y = -40 + (H + 80) * i / 90, x = base + Math.sin(y / H * 3.4 + p1) * W * .055 + Math.sin(y / H * 9 + p2) * W * .02 + rnd(-5, 5);
    coast.push([side > 0 ? x : W - x, y]);
  }
  const coastX = (y) => { const i = Math.max(0, Math.min(89, Math.floor((y + 40) / (H + 80) * 90))); return coast[i][0]; };
  const inland = side > 0 ? W + 60 : -60, land = [[inland, -60], ...coast, [inland, H + 60]];
  const isLand = (x, y) => side > 0 ? x > coastX(y) : x < coastX(y);
  // districts: cells around jittered points
  const pts = [], cols = W > H ? 7 : 5, rows = W > H ? 5 : 7;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) pts.push([(i + .5 + rnd(-.38, .38)) * W / cols, (j + .5 + rnd(-.38, .38)) * H / rows]);
  const hub = [W / 2 + side * W * (Math.max(0, wet) * .5 + rnd(-.04, .04)), H * rnd(.38, .62)];
  const cells = pts.map((p, n) => {
    let poly = [[-40, -40], [W + 40, -40], [W + 40, H + 40], [-40, H + 40]];
    for (const q of pts) {
      if (q === p) continue;
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, nx = q[0] - p[0], ny = q[1] - p[1], d = (a) => (a[0] - mx) * nx + (a[1] - my) * ny, next = [];
      poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], da = d(a), db = d(b); if (da <= 0) next.push(a); if (da * db < 0) { const t = da / (da - db); next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } });
      poly = next;
    }
    const far = Math.hypot(p[0] - hub[0], p[1] - hub[1]) / Math.hypot(W, H);
    return { n, p, poly, land: isLand(p[0], p[1]), a: rnd(-.7, .7), step: (11 + far * 34 + rnd(0, 5)) * lots, kind: far > .3 && R() < wood ? "wood" : far < .17 ? "city" : "town", seed: Math.floor(R() * 1e9) };
  });
  // borders bend the same way for both neighbours
  const bent = (a, b) => {
    const flip = a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]), s = flip ? [b, a] : [a, b], r = rng(Math.round(s[0][0] * 7 + s[0][1] * 131 + s[1][0] * 17 + s[1][1] * 311));
    let line = s;
    for (let k = 0; k < 4; k++) { const out = [line[0]]; for (let i = 1; i < line.length; i++) { const [p, q] = [line[i - 1], line[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]), o = (r() - .5) * l * .2; out.push([(p[0] + q[0]) / 2 - (q[1] - p[1]) / l * o || p[0], (p[1] + q[1]) / 2 + (q[0] - p[0]) / l * o || p[1]], q); } line = out; }
    return { line: flip ? line.slice().reverse() : line, big: r() < .46 };
  };
  cells.forEach((c) => { c.edges = c.poly.map((a, i) => bent(a, c.poly[(i + 1) % c.poly.length])); c.path = c.edges.flatMap((e) => e.line.slice(0, -1)); });
  const curve = (list) => { const out = []; for (let i = 0; i < list.length - 1; i++) { const [a, b, c, d] = [list[i - 1] || list[i], list[i], list[i + 1], list[i + 2] || list[i + 1]]; for (let k = 0; k < 14; k++) { const t = k / 14, f = (n) => .5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t); out.push([f(0), f(1)]); } } out.push(list[list.length - 1]); return out; };
  const ry = rnd(.25, .75) * H, river = curve([[inland, ry + rnd(-90, 90)], [W / 2 + side * W * .25, ry + rnd(-110, 110)], [W / 2, ry + rnd(-80, 80)], [W / 2 - side * W * .17, ry + rnd(-90, 90)], [coastX(ry) - side * 30, ry]]);
  const near = coastX(H / 2) + side * W * .06;
  const roads = [
    curve([[near - side * W * .02, -40], [near + side * W * .05, H * .25], hub, [hub[0] - side * W * .06, H * .75], [near + side * W * .09, H + 40]]),
    curve([[inland, H * rnd(.05, .3)], [W / 2 + side * W * .22, H * rnd(.2, .45)], hub, [near + side * W * .1, hub[1] + H * .1], [near, hub[1] + H * .2]]),
    curve([[W / 2 + side * W * .18, H + 40], [W / 2 + side * W * .12, H * .72], hub, [W / 2 + side * W * .1, H * .2], [W / 2 + side * W * .3, -40]]),
  ];
  const field = { x: W / 2 + side * W * (.2 + Math.max(0, wet) * .3), y: H * (hub[1] > H / 2 ? .27 : .74), a: rnd(-.5, .5) };
  return { seed, W, H, side, coast, land, cells, river, roads, field, hub, isLand };
}

function paintSector(g, S, C) {
  const line = (pts, close) => { g.beginPath(); pts.forEach((p, i) => g[i ? "lineTo" : "moveTo"](p[0], p[1])); if (close) g.closePath(); };
  g.fillStyle = C.sea; g.fillRect(0, 0, S.W, S.H);
  // depth lines off the coast
  for (let k = 1; k < 7; k++) { g.globalAlpha = .3 - k * .04; g.strokeStyle = C.ink; g.lineWidth = .7; line(S.coast.map(([x, y], i) => [x - S.side * (k * 17 + Math.sin(i * .35 + k) * 5 * k * .6), y])); g.stroke(); }
  g.globalAlpha = 1;
  g.save(); line(S.land, true); g.fillStyle = C.land; g.fill(); g.clip();
  for (const c of S.cells) {
    const R = rng(c.seed), r = 230;
    g.save(); line(c.path, true); g.clip(); g.translate(c.p[0], c.p[1]); g.rotate(c.a);
    if (c.kind === "wood") {
      g.fillStyle = C.ink; g.globalAlpha = .045; g.fillRect(-r * 2, -r * 2, r * 4, r * 4); g.globalAlpha = .26;
      for (let y = -r; y < r; y += 9) for (let x = -r; x < r; x += 9) if (R() < .82) g.fillRect(x + (y / 9 & 1) * 4.5, y, 1.1, 1.1);
    } else {
      // parcels: cross streets with gaps, some lots filled
      const s = c.step; g.strokeStyle = C.ink; g.fillStyle = C.ink;
      if (c.kind === "city") { g.globalAlpha = .1; g.fillRect(-r * 2, -r * 2, r * 4, r * 4); }   // built up: where wrecks do damage
      for (let y = -r; y < r; y += s * (.7 + R() * .7)) {
        const h = s * (.8 + R() * .5);
        g.globalAlpha = .2; g.lineWidth = .7; g.beginPath(); g.moveTo(-r, y); g.lineTo(r, y); g.stroke();
        for (let x = -r; x < r; x += s * (.45 + R() * .9)) { const k = R(); if (k < .84) { g.globalAlpha = .1 + k * .13; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h); g.stroke(); } if (k > .93) { g.globalAlpha = .1; g.fillRect(x, y, s * .6, h * .8); } }
      }
    }
    g.restore();
  }
  g.globalAlpha = 1; g.lineJoin = "round";
  line(S.river); g.strokeStyle = C.sea; g.lineWidth = 15; g.stroke(); g.globalAlpha = .3; g.strokeStyle = C.ink; g.lineWidth = .7;
  for (const o of [-7.5, 7.5]) { line(S.river.map(([x, y]) => [x, y + o])); g.stroke(); }
  for (const c of S.cells) for (const e of c.edges) { line(e.line); g.globalAlpha = e.big ? .34 : .16; g.lineWidth = e.big ? 1.3 : .8; g.stroke(); }
  S.roads.forEach((r, i) => { line(r); g.globalAlpha = 1; g.strokeStyle = C.land; g.lineWidth = 6; g.stroke(); g.globalAlpha = i ? .62 : .85; g.strokeStyle = C.ink; g.lineWidth = i ? 1.7 : 2.4; g.stroke(); });
  g.restore();
  g.globalAlpha = .7; g.strokeStyle = C.ink; g.lineWidth = 1.1; line(S.coast); g.stroke();
  // the airfield you launch from
  g.save(); g.translate(S.field.x, S.field.y); g.rotate(S.field.a); g.globalAlpha = 1; g.fillStyle = C.land; g.fillRect(-62, -26, 124, 52); g.globalAlpha = .75; g.fillStyle = C.ink; g.fillRect(-54, -2.5, 108, 5); g.rotate(.9); g.fillRect(-34, -2, 68, 4); g.restore();
  g.globalAlpha = 1;
}
