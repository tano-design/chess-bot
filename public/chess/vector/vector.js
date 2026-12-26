/* Vector Intercept: game, instruments and debrief. The ground map comes from map.js.
 * Distances are map units, times are seconds, headings are radians (0 = east, screen y points down). */
{
// ---- tuning: change these to change the feel ----
const TURN = 3.7, THRUST = 250, DRAG = .42, TOP = 330;
const GUN_GAP = .11, GUN_SPEED = 780, GUN_LIFE = .85, ROUNDS = 200, RESUPPLY = 70;
const MISSILE_SPEED = 470, MISSILE_TURN = 5, MISSILES = 3;
const COVER = 4, SIGHT = 330;                // seconds nothing can hurt you after a launch; how far you see in a blackout
const REFRESH = 5, LOW = 240;                 // blackout: seconds between radar updates; how close a drone over woods must be to show up
const CHECK = 8, DEAF = .25, DEBRIS = 150;    // seconds between transponder checks; share of civil flights that cannot answer; points lost per wreck on the city
const CONE = .19, REACH = 470, IDENT = .55, LOCK = .65;   // how wide and far your nose looks, how long to identify, then to lock
const KIND = {
  heavy: { r: 24, v: 62, turn: .25, hp: 5, pts: 300, name: "heavy", tag: "HVY" },
  fighter: { r: 15, v: 125, turn: 1.15, hp: 2, pts: 150, name: "fighter", tag: "FTR" },
  drone: { r: 11, v: 170, turn: 2.2, hp: 1, pts: 100, name: "drone", tag: "DRN" },
  civil: { r: 17, v: 70, turn: 0, hp: 2, pts: -500, name: "civil", tag: "" },
  convoy: { r: 18, v: 52, turn: 0, hp: 8, pts: 0, name: "transport", tag: "" },
};
// ---- the sectors: each has its own ground, traffic and goal ----
const SECTORS = [
  { id: "harbor", name: "Harbor", line: "Bring down four waves of fighters.", goal: "clear", seed: 40217, look: { coast: .3, wood: .2 }, waves: [{ fighter: 2 }, { fighter: 3, civil: 1 }, { fighter: 3, heavy: 1, civil: 1 }, { fighter: 5, civil: 1 }] },
  { id: "corridor", name: "Corridor", line: "Identify everything. Most of it is civil.", goal: "identify", deaf: .5, seed: 7741, look: { coast: -.2, wood: .3 }, waves: [{ civil: 3, drone: 1 }, { civil: 3, fighter: 1, drone: 1 }, { civil: 4, fighter: 2 }] },
  { id: "convoy", name: "Convoy", line: "Get two of three transports across.", goal: "escort", seed: 90133, look: { coast: .5, wood: .5 }, waves: [{ convoy: 1, fighter: 2 }, { convoy: 1, fighter: 3, civil: 1 }, { convoy: 1, fighter: 2, drone: 3 }] },
  { id: "capital", name: "Capital", line: "Stop the heavies before they reach the city.", goal: "defend", seed: 31415, look: { coast: -.2, wood: .08, lots: .72 }, waves: [{ heavy: 2 }, { heavy: 2, fighter: 2 }, { heavy: 3, fighter: 2, civil: 1 }] },
  { id: "woodland", name: "Woodland", line: "Last 90 seconds against drones.", goal: "hold", seed: 55002, look: { coast: .1, wood: .95 }, waves: [{ drone: 4 }], hold: 90, every: 2.8, most: 7 },
  { id: "blackout", name: "Blackout", line: "Far contacts only update every 5 seconds.", goal: "clear", dark: true, seed: 68820, look: { coast: .18, wood: .4 }, waves: [{ fighter: 2 }, { heavy: 1, drone: 2 }, { fighter: 3, heavy: 1, civil: 1 }, { fighter: 3, heavy: 2, civil: 1 }] },
];
const ARMED_FROM = 2;                           // fighters return fire from this wave
const MISS = 3, STRIKES = 3, CIVIL_LIMIT = 3;   // contacts that may slip past unidentified, bombs on the city, civil losses: this many ends the mission
const CALLS = ["Merlin", "Nomad", "Spectre", "Echo", "Nova", "Alpha", "Bravo", "Delta", "Sierra", "Tango", "Zulu", "Rogue", "Darkstar", "Wraith", "Comanche", "Blackbird", "Spirit", "Raptor", "Nexus", "Daemon", "Wintermute", "Balalaika", "Vanta", "Lilith"];

const $ = (id) => document.getElementById(id), rnd = (a, b) => a + Math.random() * (b - a), pad = (n, l = 2) => String(Math.round(n)).padStart(l, "0");
const clock = (t) => pad(Math.floor(t / 60)) + ":" + pad(Math.floor(t % 60)), PI = Math.PI;
const turnTo = (a, b) => ((b - a) % (2 * PI) + 3 * PI) % (2 * PI) - PI, compass = (a) => pad((Math.round(a * 180 / PI + 90) % 360 + 360) % 360, 3);
const MONO = '"B612 Mono", Menlo, monospace', SANS = 'Inter, "Helvetica Neue", Arial, sans-serif';
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// ---- opened from the Bogey box on tanodsgn.com (?site&theme=dark): take the site's theme and offer a way back ----
const query = new URLSearchParams(location.search), SITE = query.has("site") && parent !== window;
const exit = () => parent.postMessage("vector-exit", "*");
if (SITE) { document.documentElement.dataset.theme = query.get("theme") === "light" ? "light" : "dark"; for (const b of document.querySelectorAll(".exit")) { b.hidden = false; b.onclick = exit; } }

// ---- colors follow the page theme ----
const probe = document.createElement("i"); probe.hidden = true; document.body.append(probe);
let C = {};
const readColors = () => { for (const k of ["bg", "land", "sea", "ink", "mute", "pink", "threat"]) { probe.style.color = `var(--${k})`; C[k] = getComputedStyle(probe).color; } };
readColors();

// ---- sector ----
let S, ground, call, pick = 0, M = SECTORS[0], G = null, view = "brief";
const OVER = 1.6;
const paint = () => { ground = document.createElement("canvas"); ground.width = S.W * OVER; ground.height = S.H * OVER; const g = ground.getContext("2d"); g.scale(OVER, OVER); paintSector(g, S, C); };
// the airspace takes the shape of the screen it is flown on
function sector(i = pick) {
  pick = i; M = SECTORS[i]; const touch = matchMedia("(pointer:coarse)").matches, a = Math.max(.6, Math.min(2.5, (innerWidth - 20) / (innerHeight - (touch ? 190 : 110)))), area = innerWidth < 760 ? 6.5e5 : 1.2e6;
  S = makeSector(M.seed, Math.round(Math.sqrt(area * a)), Math.round(Math.sqrt(area / a)), M.look); paint();
}
const newCall = () => { call = CALLS[Math.floor(Math.random() * CALLS.length)] + "-" + pad(rnd(1, 99)); };
const KEEP = "vector-intercept-sectors";
const store = { all: () => { try { return JSON.parse(localStorage.getItem(KEEP)) || {}; } catch (e) { return {}; } }, get: () => store.all()[M.id] || 0, set: (v) => { try { localStorage.setItem(KEEP, JSON.stringify({ ...store.all(), [M.id]: v })); } catch (e) {} } };

// ---- canvas helpers ----
function fit(cv) { const d = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); } const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; }
// the map with its grid squares (A1 top left), the same names the messages use; returns the function from map units to screen
const COLS = () => (S.W > S.H ? 8 : 5), ROWS = () => Math.max(3, Math.round(S.H / (S.W / COLS())));
const square = (p) => String.fromCharCode(65 + Math.max(0, Math.min(COLS() - 1, Math.floor(p.x / S.W * COLS())))) + (1 + Math.max(0, Math.min(ROWS() - 1, Math.floor(p.y / S.H * ROWS()))));
function chart(g, w, h, dim = 1) {
  const l = 22, t = 2, k = Math.min((w - l * 2) / S.W, (h - t - 20) / S.H), x0 = (w - S.W * k) / 2, y0 = t + (h - t - 20 - S.H * k) / 2;
  const P = (x, y) => [x0 + x * k, y0 + y * k]; P.k = k; P.box = [x0, y0, S.W * k, S.H * k];
  g.globalAlpha = dim; g.drawImage(ground, x0, y0, S.W * k, S.H * k); g.globalAlpha = 1; g.strokeStyle = C.ink; g.fillStyle = C.mute; g.lineWidth = 1; g.font = `11px ${SANS}`; g.textAlign = "center";
  const nx = COLS(), ny = ROWS();
  for (let i = 0; i < nx; i++) { const X = Math.round(x0 + S.W * k * i / nx) + .5; g.globalAlpha = 1; g.fillText(String.fromCharCode(65 + i), X + S.W * k / nx / 2, y0 + S.H * k + 14); if (i) { g.globalAlpha = .16; g.beginPath(); g.moveTo(X, y0); g.lineTo(X, y0 + S.H * k); g.stroke(); } }
  for (let i = 0; i < ny; i++) { const Y = Math.round(y0 + S.H * k * i / ny) + .5; g.globalAlpha = 1; g.fillText(i + 1, x0 - 11, Y + S.H * k / ny / 2 + 4); if (i) { g.globalAlpha = .16; g.beginPath(); g.moveTo(x0, Y); g.lineTo(x0 + S.W * k, Y); g.stroke(); } }
  g.globalAlpha = 1; return P;
}
const corners = (g, x, y, r, c, lw = 1.5) => { const q = Math.max(4, r * .42); g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + a * r, y + b * (r - q)); g.lineTo(x + a * r, y + b * r); g.lineTo(x + a * (r - q), y + b * r); } g.stroke(); };
const label = (g, t, x, y, c, { size = 11, font = MONO, align = "left", weight = 400 } = {}) => { g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.lineWidth = 3; g.lineJoin = "round"; g.strokeStyle = C.bg; g.globalAlpha *= .85; g.strokeText(t, x, y); g.globalAlpha /= .85; g.fillStyle = c; g.fillText(t, x, y); };
const jet = (g, x, y, a, s, fill, stroke) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(13 * s, 0); g.lineTo(-7 * s, -8 * s); g.lineTo(-7 * s, 8 * s); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.4; g.stroke(); } g.restore(); };
function symbol(g, c, x, y, h, s = 1) {   // unknown = open square, hostile = orange arrow (heavies are long), civil = circle, transport = outlined arrow
  if (c.kind === "convoy") { jet(g, x, y, h, 1.25 * s, C.bg, C.pink); return; }
  g.strokeStyle = C.ink; g.lineWidth = 1.5;
  if (!c.known) { g.strokeRect(x - 5 * s, y - 5 * s, 10 * s, 10 * s); return; }
  if (c.kind === "civil") { g.beginPath(); g.arc(x, y, 6 * s, 0, 7); g.stroke(); return; }
  if (c.kind === "heavy") { g.save(); g.translate(x, y); g.rotate(h); g.fillStyle = C.threat; g.beginPath(); g.moveTo(17 * s, 0); g.lineTo(7 * s, -9 * s); g.lineTo(-13 * s, -9 * s); g.lineTo(-7 * s, 0); g.lineTo(-13 * s, 9 * s); g.lineTo(7 * s, 9 * s); g.closePath(); g.fill(); g.restore(); return; }
  jet(g, x, y, h, c.kind === "drone" ? .55 * s : .85 * s, C.threat);
}

// ---- sound, off until asked for ----
let ac = null, loud = false;
function beep(f, t = .07, { to = f, type = "square", v = .035 } = {}) { if (!loud || !ac) return; const o = ac.createOscillator(), a = ac.createGain(), n = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), n + t); a.gain.setValueAtTime(v, n); a.gain.exponentialRampToValueAtTime(.0001, n + t); o.connect(a).connect(ac.destination); o.start(); o.stop(n + t); }
const sound = () => { loud = !loud; if (loud && !ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { loud = false; } } if (loud && ac.state === "suspended") ac.resume(); $("snd").textContent = loud ? "Sound on" : "Sound off"; $("snd").setAttribute("aria-pressed", loud); beep(880); };

// ---- the sortie ----
const keys = {};
const to = (a, b) => { const x = b.x - a.x, y = b.y - a.y; return { x, y, d: Math.hypot(x, y), a: Math.atan2(y, x) }; };
const outside = (o) => o.x < 0 || o.y < 0 || o.x > S.W || o.y > S.H;
const wrap = (o) => { const x = o.x, y = o.y; o.x = (o.x + S.W) % S.W; o.y = (o.y + S.H) % S.H; return Math.abs(o.x - x) + Math.abs(o.y - y) > 9; };
const nameOf = (c) => (c.kind === "convoy" ? "HAULER-" : !c.known ? "UNKNOWN-" : c.kind === "civil" ? "CIVIL-" : "BANDIT-") + pad(c.id);
const districtAt = (x, y) => { let b = 0, d = 1e9; S.cells.forEach((c, i) => { const q = (c.p[0] - x) ** 2 + (c.p[1] - y) ** 2; if (q < d) { d = q; b = i; } }); return b; };
const over = (o) => (!S.isLand(o.x, o.y) ? "water" : S.cells[districtAt(o.x, o.y)].kind);
const say = (t) => { G.msg = t; G.msgAt = G.t; };
const foe = (c) => c.kind !== "civil" && c.kind !== "convoy";

function launch() {
  const f = S.field, a = f.a + (S.side > 0 ? PI : 0);
  G.ship = { x: f.x - Math.cos(a) * 45, y: f.y - Math.sin(a) * 45, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, a, hp: 100, safe: COVER, cool: 0, burn: false }; G.path.push(null);
}
function spawn(kind, x, y, h) {
  const c = { id: ++G.count, kind, x, y, h, hp: KIND[kind].hp, ident: 0, lock: 0, known: kind === "convoy", born: G.t, think: rnd(0, 1), aim: h, cool: rnd(1.5, 4), trail: [], mark: 0, live: true, fix: { x, y, h }, deaf: kind !== "civil" || Math.random() < (M.deaf || DEAF), code: Array.from({ length: 4 }, () => Math.floor(rnd(0, 8))).join(""), note: "" };
  G.contacts.push(c); G.record.push(c); return c;
}
function edge(kind) {
  if (kind === "convoy") { const l = Math.random() < .5, y = S.H * rnd(.25, .75), y2 = S.H * rnd(.25, .75); return { x: l ? 2 : S.W - 2, y, h: Math.atan2(y2 - y, l ? S.W : -S.W) }; }
  let p, n = 0; do { const e = Math.random() < S.W / (S.W + S.H); p = e ? { x: rnd(0, S.W), y: Math.random() < .5 ? 2 : S.H - 2 } : { x: Math.random() < .5 ? 2 : S.W - 2, y: rnd(0, S.H) }; } while (to(G.ship || S.field, p).d < 330 && ++n < 40);
  p.h = Math.atan2(S.H / 2 - p.y, S.W / 2 - p.x) + (M.goal === "defend" ? 0 : rnd(-.6, .6)); return p;
}
function wave() {
  G.wave++; G.gapT = 0; const w = M.waves[G.wave - 1];
  if (G.wave > 1) { G.rounds = Math.min(ROUNDS, G.rounds + RESUPPLY); G.missiles = Math.min(MISSILES, G.missiles + 2); }
  const list = Object.entries(w).flatMap(([k, n]) => Array(n).fill(k)).map((k) => { const p = edge(k); return spawn(k, p.x, p.y, p.h); });
  if (M.goal === "escort") say(`${nameOf(list[0])} entering at ${square(list[0])}.`); else say(`${list.length} contacts. First at ${square(list[0])}.`); beep(520, .12, { to: 780 });
}
function deploy() {
  sector(pick); newCall();
  G = { t: 0, wave: 0, score: 0, contacts: [], record: [], shots: [], birds: [], bits: [], marks: [], losses: [], path: [], hist: [], fired: [], count: 0, rounds: ROUNDS, missiles: MISSILES, reserve: 2, wait: 0, gapT: 0, exposure: S.cells.map(() => 0), target: null, tick: 0, civil: 0, missed: 0, through: 0, lostHaul: 0, strikes: 0, feed: 0, done: null, why: "", paused: false, shake: 0, ping: 0, asked: null, sweepT: REFRESH, debris: 0, msg: "", msgAt: 0 };
  for (const k in keys) keys[k] = false;
  launch(); show("play"); wave();
}
const finish = (how, why, wait = 2.2) => { if (G.done) return; G.done = how; G.why = why; G.wait = wait; say(why); if (how === "clear") beep(660, .5, { to: 990, type: "sine", v: .06 }); };
function burst(x, y, col, n = 14) { for (let i = 0; i < n; i++) { const a = rnd(0, 7), v = rnd(20, 150); G.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a, t: rnd(.3, .9), col }); } }
function identify(c) { c.known = true; c.idAt = G.t; if (c.kind === "civil") { G.score += 50; c.note = ""; say(`${nameOf(c)}. Leave it.`); beep(660, .16, { to: 440, type: "sine", v: .06 }); } else { G.score += 25; c.note = ""; say(`${nameOf(c)}, hostile ${KIND[c.kind].name}.`); beep(980, .09); } }
function leave(c, how) { c.gone = G.t; c.how = how; const i = G.contacts.indexOf(c); if (i >= 0) G.contacts.splice(i, 1); if (G.target === c) G.target = null; }
function down(c, how) {
  if (!c.known) { c.known = true; c.idAt = G.t; } leave(c, how); burst(c.x, c.y, foe(c) ? C.threat : C.ink, 16); G.marks.push({ x: c.x, y: c.y, id: c.id, kind: c.kind, t: G.t }); G.score = Math.max(0, G.score + KIND[c.kind].pts); beep(170, .3, { to: 45, type: "sawtooth", v: .06 });
  if (c.kind === "convoy") { G.lostHaul++; if (G.lostHaul > 1) finish("lost", "Two transports lost."); else say(`${nameOf(c)} lost.`); return; }
  if (c.kind === "civil") { G.civil++; if (G.civil >= CIVIL_LIMIT) finish("lost", "Three civil aircraft lost. You are recalled."); else say(`Civil aircraft lost. ${CIVIL_LIMIT - G.civil} more and you are recalled.`); return; }
  if (c.kind === "heavy" && how === "guns") { say(`${nameOf(c)} split into two fighters.`); for (const s of [-1, 1]) { const f = spawn("fighter", c.x, c.y, c.h + s * .9); f.x += Math.cos(f.h) * 18; f.y += Math.sin(f.h) * 18; } return; }
  if (how !== "ram" && over(c) === "city") { G.debris++; G.score = Math.max(0, G.score - DEBRIS); say(`Splash ${nameOf(c)}. Wreck hit the city, -${DEBRIS}.`); return; }
  say(`Splash ${nameOf(c)}.`);
}
// ask every unknown contact who it is; answers come back nearest first and land on the contact's own label
function check() {
  if (!G.ship || G.paused || G.done || G.ping > 0) return;
  const list = G.contacts.filter((c) => !c.known && !c.note); if (!list.length) { say("Nothing new to check."); return; }
  G.ping = CHECK; beep(1500, .12, { type: "sine", v: .05 }); for (const c of list) c.due = G.t + .5 + to(G.ship, c).d / 900; G.asked = { list, yes: 0, no: 0 };
}
function answers() {
  const q = G.asked; if (!q) return;
  for (const c of q.list.slice()) {
    if (c.known || c.gone) { q.list.splice(q.list.indexOf(c), 1); continue; } if (G.t < c.due) continue; q.list.splice(q.list.indexOf(c), 1);
    if (c.deaf) { c.note = "NO REPLY"; q.no++; } else { c.known = true; c.idAt = G.t; c.note = c.code; q.yes++; beep(660, .08, { type: "sine", v: .04 }); }
  }
  if (!q.list.length) { if (q.yes + q.no) say(`${q.yes} replied, ${q.no} silent.`); G.asked = null; }
}
function hurt(n) {
  const s = G.ship; if (!s || s.safe > 0) return; s.hp = Math.max(0, s.hp - n); s.safe = 1; G.shake = .25; beep(110, .2, { to: 60, type: "sawtooth", v: .07 });
  if (s.hp > 0) return;
  burst(s.x, s.y, C.pink, 26); G.losses.push({ x: s.x, y: s.y }); G.ship = null; G.target = null;
  if (G.reserve > 0) { G.reserve--; G.wait = 1.9; say("Aircraft lost. Next one is taking off."); } else finish("lost", "All three aircraft lost.");
}
function missile() {
  const c = G.target; if (!G.ship || G.paused || G.done) return;
  if (!G.missiles) { say("No missiles."); return; } if (!c || c.lock < 1) { say("No lock."); beep(200, .08); return; }
  G.missiles--; G.birds.push({ x: G.ship.x, y: G.ship.y, a: G.ship.a, c, t: 5, trail: [] }); beep(300, .35, { to: 1200, type: "sawtooth" });
}

function step(dt) {
  const s = G.ship; G.t += dt; G.ping = Math.max(0, G.ping - dt); answers(); const fresh = M.dark && (G.sweepT -= dt) <= 0; if (fresh) G.sweepT = REFRESH; G.shake = Math.max(0, G.shake - dt);
  if (s) {
    s.a += ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * TURN * dt; s.burn = !!keys.up; s.safe -= dt; s.cool -= dt;
    if (s.burn) { s.vx += Math.cos(s.a) * THRUST * dt; s.vy += Math.sin(s.a) * THRUST * dt; }
    const k = Math.exp(-DRAG * dt), v = Math.hypot(s.vx, s.vy), f = k * (v > TOP ? TOP / v : 1); s.vx *= f; s.vy *= f; s.x += s.vx * dt; s.y += s.vy * dt; if (wrap(s)) G.path.push(null);
    if ((keys.fire || G.tap) && s.cool <= 0 && G.rounds >= 1) { G.tap = false; s.cool = GUN_GAP; G.rounds--; const r = { n: G.fired.length }; G.fired.push(0); G.shots.push({ ...r, x: s.x + Math.cos(s.a) * 15, y: s.y + Math.sin(s.a) * 15, vx: s.vx + Math.cos(s.a) * GUN_SPEED, vy: s.vy + Math.sin(s.a) * GUN_SPEED, t: GUN_LIFE }); beep(420, .04, { to: 180, v: .025 }); }
    if (G.rounds < 20) G.rounds = Math.min(20, G.rounds + dt * 1.6);          // never quite empty
    // what the nose is looking at: stay on the current one unless another is much better
    let best = null, bs = 1e9; for (const c of G.contacts) { if (c.kind === "convoy" || !c.live) continue; const v = to(s, c), off = Math.abs(turnTo(s.a, v.a)); c.off = off; if (v.d < REACH && off < Math.max(CONE, 24 / v.d)) { const q = off * 500 + v.d * .3 - (c === G.target ? 60 : 0) + (c.known && c.kind === "civil" ? 200 : 0); if (q < bs) { bs = q; best = c; } } }
    if (best) { G.target = best; best.hold = .5; if (!best.known) { best.ident += dt / IDENT; if (best.ident >= 1) identify(best); } else if (best.kind !== "civil" && best.lock < 1) { best.lock += dt / LOCK; if (best.lock >= 1) beep(1320, .16); } }
    for (const c of G.contacts) if (c !== best) { c.hold = (c.hold || 0) - dt; if (c.hold <= 0) { c.lock = 0; if (!c.known) c.ident = Math.max(0, c.ident - dt * .6); if (G.target === c) G.target = null; } }
  } else if ((G.wait -= dt) <= 0 && !G.done) launch();
  const haul = G.contacts.find((c) => c.kind === "convoy"), city = { x: S.hub[0], y: S.hub[1] };
  for (const c of G.contacts.slice()) {
    // what it is after: heavies the city, some fighters the transport, the rest you
    const K = KIND[c.kind], goal = M.goal === "defend" && c.kind === "heavy" ? city : haul && foe(c) && c.id % 3 ? haul : s, v = goal && to(c, goal); c.think -= dt;
    if (K.turn && c.think <= 0) { c.think = rnd(.5, 1.3); c.aim = goal === city ? v.a : v && Math.random() < (c.kind === "heavy" ? .35 : .8) ? v.a + rnd(-.5, .5) : c.h + rnd(-1.2, 1.2); }
    c.h += Math.max(-K.turn * dt, Math.min(K.turn * dt, turnTo(c.h, c.aim))); const speed = K.v * (1 + (G.wave - 1) * .05) * (goal === city ? .55 : 1);
    c.x += Math.cos(c.h) * speed * dt; c.y += Math.sin(c.h) * speed * dt;
    // civil flights and transports cross once and leave; hostiles stay and come round again
    if (!foe(c)) { if (outside(c)) { if (c.kind === "convoy") { G.through++; G.score += 600; leave(c, "through"); say(`${nameOf(c)} is through.`); } else { if (!c.known && M.goal === "identify") { G.missed++; if (G.missed >= MISS) finish("lost", "Three contacts left unidentified."); else say(`One left unidentified. ${MISS - G.missed} more ends it.`); } leave(c, "left"); } continue; } }
    else { if (wrap(c)) c.trail.length = 0; G.exposure[districtAt(c.x, c.y)] += dt; }
    if (goal === city && v.d < 16) { G.strikes++; leave(c, "strike"); burst(c.x, c.y, C.threat, 24); G.shake = .3; beep(80, .5, { to: 35, type: "sawtooth", v: .08 }); if (G.strikes >= STRIKES) finish("lost", "The city was hit three times."); else say(`The city was hit. ${STRIKES - G.strikes} more ends it.`); continue; }
    if ((c.mark -= dt) <= 0) { c.mark = .45; c.trail.push([c.x, c.y]); if (c.trail.length > 6) c.trail.shift(); }
    // what radar shows: everything, except low drones over woods, and in a blackout far contacts sit at their last update
    const far = s ? to(s, c).d : 1e9; if (c.kind === "drone" && far > LOW && over(c) === "wood") { c.live = false; c.fix = null; }
    else { c.live = !M.dark || c.kind === "convoy" || far < SIGHT; if (c.live || fresh) c.fix = { x: c.x, y: c.y, h: c.h }; }
    if (c.kind === "fighter" && G.wave >= ARMED_FROM && v && (c.cool -= dt) <= 0 && v.d < 360 && Math.abs(turnTo(c.h, v.a)) < .3) { c.cool = rnd(2, 3.6); G.shots.push({ x: c.x, y: c.y, vx: Math.cos(v.a) * 270, vy: Math.sin(v.a) * 270, t: 1.7, foe: true }); }
    if (foe(c) && haul && to(c, haul).d < K.r + 12) { haul.hp -= 3; down(c, "ram"); if (haul.hp <= 0 && !haul.gone) down(haul, "ram"); continue; }
    if (s && G.ship && s.safe <= 0 && c.kind !== "convoy" && to(c, s).d < K.r + 8) { hurt(50); down(c, "ram"); if (!G.ship) break; }
  }
  for (const b of G.shots) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.t -= dt; if (outside(b)) b.t = 0; if (b.t <= 0) continue;      // rounds end at the edge of the map
    if (b.foe) { if (G.ship && to(b, G.ship).d < 11) { b.t = 0; hurt(20); } else if (haul && !haul.gone && to(b, haul).d < KIND.convoy.r) { b.t = 0; if (--haul.hp <= 0) down(haul, "guns"); } continue; }
    const c = G.contacts.find((c) => c.kind !== "convoy" && to(b, c).d < KIND[c.kind].r); if (!c) continue; b.t = 0; G.fired[b.n] = 1; c.hp--; burst(b.x, b.y, C.ink, 3); if (c.hp <= 0) down(c, "guns");
  }
  for (const m of G.birds) {
    m.t -= dt; if (!G.contacts.includes(m.c)) m.c = null; if (m.c) { const v = to(m, m.c); m.a += Math.max(-MISSILE_TURN * dt, Math.min(MISSILE_TURN * dt, turnTo(m.a, v.a))); if (v.d < KIND[m.c.kind].r + 5) { m.t = 0; down(m.c, "missile"); } }
    m.trail.push([m.x, m.y]); if (m.trail.length > 46) m.trail.shift(); m.x += Math.cos(m.a) * MISSILE_SPEED * dt; m.y += Math.sin(m.a) * MISSILE_SPEED * dt; if (outside(m)) m.t = 0;
  }
  for (const b of G.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.t -= dt; }
  G.shots = G.shots.filter((b) => b.t > 0); G.birds = G.birds.filter((m) => m.t > 0); G.bits = G.bits.filter((b) => b.t > 0);
  G.tick -= dt; if (G.tick <= 0) { G.tick = .1; if (G.ship) G.path.push([G.ship.x, G.ship.y]); G.hist.push(G.ship ? G.ship.hp : 0); }
  if (G.done) { if (G.ship) G.wait -= dt; if (G.wait <= 0) debrief(); return; }
  if (M.hold) {   // drones keep coming until the clock runs out
    if (G.t >= M.hold) { finish("clear", "Time. Airspace held."); return; }
    if ((G.feed -= dt) <= 0) { G.feed = M.every * (1 - .4 * G.t / M.hold); if (G.contacts.length < M.most) { const p = edge("drone"); spawn(Math.random() < .12 ? "civil" : "drone", p.x, p.y, p.h); } if (G.rounds < 60) G.rounds += 25; }
  } else if (!G.contacts.some((c) => M.goal === "identify" || c.kind !== "civil")) {
    if (G.wave === M.waves.length) { finish("clear", M.goal === "escort" ? "Convoy delivered." : "Airspace clear.", 2.4); return; }
    G.gapT += dt; if (G.gapT > 1.6) wave();
  }
}

// ---- drawing the airspace ----
const cityMark = (g, P, hot) => { const [x, y] = P(S.hub[0], S.hub[1]); corners(g, x, y, 30, hot ? C.threat : C.ink, 2); label(g, "City", x, y + 46, C.ink, { font: SANS, size: 13, weight: 600, align: "center" }); };
function draw() {
  const [g, w, h] = fit($("cv")); if (w < 10) return; const P = chart(g, w, h), k = P.k, s = G.ship, [bx, by, bw, bh] = P.box, big = Math.max(.8, Math.min(1.2, k * 1.15));
  g.save(); g.beginPath(); g.rect(bx, by, bw, bh); g.clip(); if (G.shake && !calm.matches) g.translate(rnd(-3, 3), rnd(-3, 3));
  if (M.dark && s) { const [x, y] = P(s.x, s.y); g.globalAlpha = .55; g.fillStyle = C.bg; g.beginPath(); g.rect(bx, by, bw, bh); g.arc(x, y, SIGHT * k, 0, 7, true); g.fill(); g.globalAlpha = .35; g.strokeStyle = C.ink; g.lineWidth = 1; g.beginPath(); g.arc(x, y, SIGHT * k, 0, 7); g.stroke(); g.globalAlpha = 1; }
  if (M.goal === "defend") cityMark(g, P, G.contacts.some((c) => c.kind === "heavy" && to(c, { x: S.hub[0], y: S.hub[1] }).d < 150));
  g.strokeStyle = C.mute; g.lineWidth = 1.2; for (const m of G.marks) { const [x, y] = P(m.x, m.y), a = G.t - m.t; g.globalAlpha = Math.max(.4, 1 - a / 3); g.beginPath(); g.moveTo(x - 4, y - 4); g.lineTo(x + 4, y + 4); g.moveTo(x + 4, y - 4); g.lineTo(x - 4, y + 4); g.stroke(); if (a < .6) { g.globalAlpha = 1 - a / .6; g.beginPath(); g.arc(x, y, 6 + a * 60, 0, 7); g.stroke(); } }
  g.globalAlpha = 1;
  if (s) { const [x, y] = P(s.x, s.y); g.strokeStyle = C.ink; g.lineWidth = 1; g.globalAlpha = .3; for (const o of [-CONE, CONE]) { g.beginPath(); g.moveTo(x + Math.cos(s.a + o) * 30, y + Math.sin(s.a + o) * 30); g.lineTo(x + Math.cos(s.a + o) * REACH * k, y + Math.sin(s.a + o) * REACH * k); g.stroke(); } g.globalAlpha = 1; }
  for (const c of G.contacts) {
    if (!c.fix) continue; const f = c.live ? c : c.fix, [x, y] = P(f.x, f.y), col = c.kind === "convoy" ? C.pink : c.known && foe(c) ? C.threat : C.ink, L = KIND[c.kind].v * .6 * k;
    // where it was (dots) and where it will be (line): speed and turn at a glance
    g.fillStyle = C.ink; if (c.live) c.trail.forEach((p, i) => { const [a, b] = P(p[0], p[1]); g.globalAlpha = .12 + i * .09; g.fillRect(a - 1.2, b - 1.2, 2.4, 2.4); });
    g.globalAlpha = .7; g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(x + Math.cos(f.h) * 13, y + Math.sin(f.h) * 13); g.lineTo(x + Math.cos(f.h) * (13 + L), y + Math.sin(f.h) * (13 + L)); g.stroke(); g.globalAlpha = c.live ? 1 : .5;
    symbol(g, c, x, y, f.h, big); const T = c === G.target, off = T ? 40 * big : 15, left = x > bx + bw - 100;
    label(g, nameOf(c), x + (left ? -off : off), y - (T ? 16 : 9), C.ink, { align: left ? "right" : "left" });
    if (c.note) label(g, c.note, x + (left ? -off : off), y + (T ? -3 : 4), C.mute, { align: left ? "right" : "left" }); g.globalAlpha = 1;
    if (c.kind === "convoy") { g.strokeStyle = C.pink; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 14, y + 22); g.lineTo(x - 14 + 28 * c.hp / KIND.convoy.hp, y + 22); g.stroke(); }
    if (T && !(c.known && c.kind === "civil")) { const q = c.known ? c.lock : c.ident; corners(g, x, y, (34 - 18 * Math.min(1, q)) * big, C.ink, c.lock >= 1 ? 2.6 : 1.5); if (c.lock >= 1) label(g, "LOCK", x + (left ? -off : off), y + 22, C.ink, { align: left ? "right" : "left", weight: 700 }); }
  }
  for (const b of G.shots) { const [x, y] = P(b.x, b.y), v = Math.hypot(b.vx, b.vy), q = b.foe ? 7 : 9; g.strokeStyle = b.foe ? C.threat : C.pink; g.lineWidth = b.foe ? 2.4 : 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x - b.vx / v * q, y - b.vy / v * q); g.stroke(); }
  for (const m of G.birds) { g.strokeStyle = C.pink; g.lineWidth = 1; g.globalAlpha = .6; g.beginPath(); m.trail.forEach((p, i) => { const [x, y] = P(p[0], p[1]); g[i ? "lineTo" : "moveTo"](x, y); }); g.stroke(); g.globalAlpha = 1; const [x, y] = P(m.x, m.y); jet(g, x, y, m.a, .4, C.pink); }
  for (const b of G.bits) { const [x, y] = P(b.x, b.y); g.globalAlpha = Math.min(1, b.t * 2); g.strokeStyle = b.col; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b.a) * 6, y + Math.sin(b.a) * 6); g.stroke(); }
  g.globalAlpha = 1;
  if (s) {
    const [x, y] = P(s.x, s.y); if (s.burn && G.t * 28 % 2 < 1.3) { g.save(); g.translate(x, y); g.rotate(s.a); g.strokeStyle = C.pink; g.lineWidth = 1.3; g.beginPath(); g.moveTo(-9, -4); g.lineTo(-21, 0); g.lineTo(-9, 4); g.stroke(); g.restore(); }
    // while the ring is closing nothing can hurt you
    if (s.safe > 0) { g.strokeStyle = C.pink; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 25, -PI / 2, -PI / 2 + 2 * PI * Math.min(1, s.safe / COVER)); g.stroke(); }
    jet(g, x, y, s.a, big, C.pink); if (G.t < 6 || s.safe > 0) label(g, call.toUpperCase(), x, y + 42, C.pink, { align: "center" });
  }
  g.restore();
}

// ---- the two lines around it ----
const TRI = (on) => `<svg viewBox="-1 -1 18 22" class="${on ? "" : "off"}"><path d="M8 0 16 20H0Z"/></svg>`, set = (id, v) => { const e = $(id); if (e.textContent !== String(v)) e.textContent = v; };
$("rBar").innerHTML = "<i></i>".repeat(10); let sig = "";
const progress = () => ({ clear: `Wave ${G.wave} of ${M.waves.length}`, identify: `Wave ${G.wave} of ${M.waves.length}, ${G.missed} missed`, escort: `${G.through} of 2 through`, defend: `Wave ${G.wave} of ${M.waves.length}, city hit ${G.strikes} of ${STRIKES}`, hold: `${Math.max(0, Math.ceil((M.hold || 0) - G.t))} seconds left` }[M.goal]);
function panels() {
  const hp = G.ship ? G.ship.hp : 0; set("tTime", clock(G.t)); set("tGoal", progress()); set("rAmmo", Math.floor(G.rounds)); set("rPing", G.ping > 0 ? Math.ceil(G.ping) + " s" : "Ready"); set("msg", G.t - G.msgAt < 5 ? G.msg : "");
  const q = [hp, G.missiles, G.reserve].join(); if (q !== sig) { sig = q; [...$("rBar").children].forEach((e, i) => e.className = i < hp / 10 ? "" : "off"); $("rMis").innerHTML = [0, 1, 2].map((i) => TRI(i < G.missiles)).join(""); $("rAir").innerHTML = [0, 1].map((i) => TRI(i < G.reserve)).join(""); }
}

// ---- sector choice ----
function brief() {
  const best = store.all(); $("list").replaceChildren(...SECTORS.map((m, i) => { const b = document.createElement("button"); b.setAttribute("aria-pressed", i === pick); b.innerHTML = `${m.name}${best[m.id] ? `<span>${Number(best[m.id]).toLocaleString("en-US")}</span>` : ""}<small>${m.line}</small>`; b.onclick = () => { if (i !== pick) { sector(i); brief(); $("list").children[i].focus({ preventScroll: true }); } }; return b; })); drawBrief();
}
function drawBrief() {
  const [g, w, h] = fit($("bcv")); if (w < 10) return; const P = chart(g, w, h), [x, y] = P(S.field.x, S.field.y);
  jet(g, x, y, S.field.a + (S.side > 0 ? PI : 0), 1.1, C.pink); label(g, "Runway", x, y + 42, C.ink, { font: SANS, size: 13, weight: 600, align: "center" }); if (M.goal === "defend") cityMark(g, P); else { const [cx, cy] = P(S.hub[0], S.hub[1]); label(g, "City", cx, cy + 24, C.ink, { font: SANS, size: 13, weight: 600, align: "center" }); }
}

// ---- debrief ----
function debrief() {
  const g = G, foes = g.record.filter((c) => foe(c) && ["guns", "missile", "ram"].includes(c.how)).length, hits = g.fired.reduce((a, b) => a + b, 0), acc = g.fired.length ? hits / g.fired.length : 0, hp = g.ship ? g.ship.hp : 0, won = g.done === "clear";
  if (won) g.score += Math.round(acc * 1000) + g.reserve * 400 + hp * 4 - g.missed * 200 - g.strikes * 300; g.score = Math.max(0, g.score);
  const best = store.get(), record = won && g.score > best; if (record) store.set(g.score);
  set("eRate", won ? M.name + " held" : g.done === "abort" ? "Returned early" : M.name + " lost"); set("eSay", !won ? g.done === "abort" ? "The remaining traffic has been reclassified as acceptable." : g.why : g.civil ? "Collateral events are excluded from this summary." : g.reserve === 2 && acc >= .35 ? "Your performance will be used in brochures." : "Residents were not informed and do not need to be.");
  set("eScore", g.score.toLocaleString("en-US")); set("eBest", record ? "Score, new best" : best ? `Score, best ${best.toLocaleString("en-US")}` : "Score"); set("eSum", `${clock(g.t)}, ${foes} hostile${foes === 1 ? "" : "s"} down${g.civil ? `, ${g.civil} civil lost` : ""}${g.debris ? `, ${g.debris} wreck${g.debris === 1 ? "" : "s"} on the city` : ""}`);
  set("eAcc", Math.round(acc * 100) + "%"); $("dots").innerHTML = g.fired.map((h) => `<i class="${h ? "h" : ""}"></i>`).join(""); set("eInt", hp + "%");
  const seen = g.record.filter((c) => c.idAt !== undefined); set("eId", seen.length ? (seen.reduce((a, c) => a + c.idAt - c.born, 0) / seen.length).toFixed(1) + " s" : "None");
  $("lanes").innerHTML = g.record.filter((c) => c.kind !== "convoy").map((c) => { const end = c.gone || g.t, id = c.idAt === undefined ? end : c.idAt, pc = (t) => (t / g.t * 100).toFixed(2); return `<div class="${c.kind === "civil" ? "civ" : ""}"><i style="left:${pc(c.born)}%;width:${pc(id - c.born)}%"></i><i class="k" style="left:${pc(id)}%;width:max(2px,${pc(end - id)}%)"></i></div>`; }).join("");
  $("again").textContent = won && pick < SECTORS.length - 1 ? "Next sector" : "Redeploy"; $("again").onclick = () => { if (won && pick < SECTORS.length - 1) pick++; go(); };
  show("end"); scrollTo(0, 0); drawEnd();
}
function drawEnd() {
  const [g, w, h] = fit($("ecv")); if (w < 10) return; const P = chart(g, w, h, .6), [bx, by, bw, bh] = P.box, max = Math.max(1, ...G.exposure);
  g.save(); g.beginPath(); g.rect(bx, by, bw, bh); g.clip();
  // districts by time spent under hostile traffic
  S.cells.forEach((c, i) => { const e = G.exposure[i] / max; if (e < .04) return; g.beginPath(); c.path.forEach((p, n) => g[n ? "lineTo" : "moveTo"](...P(p[0], p[1]))); g.closePath(); g.globalAlpha = .03 + e * .2; g.fillStyle = C.ink; g.fill(); }); g.globalAlpha = 1;
  g.strokeStyle = C.pink; g.lineWidth = 1.6; g.lineJoin = "round"; g.beginPath(); let up = true; for (const p of G.path) { if (!p) { up = true; continue; } const q = P(p[0], p[1]); g[up ? "moveTo" : "lineTo"](q[0], q[1]); up = false; } g.stroke();
  G.marks.forEach((m) => { const [x, y] = P(m.x, m.y); if (m.kind === "civil") { g.strokeStyle = C.ink; g.lineWidth = 1.8; g.beginPath(); g.arc(x, y, 7, 0, 7); g.stroke(); label(g, "Civil", x + 12, y + 4, C.ink, { font: SANS, size: 13 }); } else if (m.kind === "convoy") label(g, "Transport lost", x + 12, y + 4, C.ink, { font: SANS, size: 13 }); else corners(g, x, y, 8, C.ink, 1.6); });
  G.losses.forEach((m) => { const [x, y] = P(m.x, m.y); jet(g, x, y, PI / 2, 1, C.bg, C.pink); label(g, "Aircraft lost", x + 14, y + 4, C.pink, { font: SANS, size: 13, weight: 600 }); });
  const t = S.cells[G.exposure.indexOf(max)]; if (max > 1 && t) { const [tx, ty] = P(t.p[0], t.p[1]), x = Math.max(bx + 96, Math.min(bx + bw - 96, tx)), y = Math.max(by + 20, Math.min(by + bh - 12, ty)); label(g, `Most hostile traffic, ${Math.round(max)} s`, x, y, C.ink, { font: SANS, size: 13, weight: 600, align: "center" }); }
  g.restore();
  const [a, aw, ah] = fit($("icv")), n = Math.max(2, G.hist.length); a.strokeStyle = C.ink; a.globalAlpha = .2; a.beginPath(); a.moveTo(0, ah - .5); a.lineTo(aw, ah - .5); a.stroke(); a.globalAlpha = 1; a.lineWidth = 1.6; a.beginPath(); G.hist.forEach((v, i) => a[i ? "lineTo" : "moveTo"](i / (n - 1) * aw, 2 + (1 - v / 100) * (ah - 4))); a.stroke();
}

// ---- screens, input, loop ----
function show(v) { view = v; $("brief").hidden = v !== "brief"; $("play").hidden = v !== "play"; $("end").hidden = v !== "end"; $("hold").hidden = true; if (v === "play") { set("tName", M.name); sig = ""; } }
const pause = (on) => { if (view !== "play" || G.done) return; G.paused = on; $("hold").hidden = !on; $("pause").textContent = on ? "Resume" : "Pause"; for (const k in keys) keys[k] = false; if (on) $("resume").focus({ preventScroll: true }); else if (document.activeElement) document.activeElement.blur(); };
const go = () => { $("pause").textContent = "Pause"; if (document.activeElement) document.activeElement.blur(); deploy(); };
$("deploy").onclick = $("restart").onclick = go;
$("other").onclick = () => { sector(pick); show("brief"); brief(); scrollTo(0, 0); };
$("resume").onclick = () => pause(false); $("pause").onclick = () => pause(!G.paused); $("abort").onclick = () => { G.done = "abort"; G.paused = false; debrief(); }; $("snd").onclick = () => { sound(); $("snd").blur(); };
const KEYS = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", Space: "fire" };
addEventListener("keydown", (e) => {
  if (SITE && view !== "play" && e.code === "Escape") { exit(); return; }
  if (view !== "play" || e.metaKey || e.ctrlKey || e.altKey) return; const k = KEYS[e.code];
  if (!e.repeat) { if (e.code === "KeyP" || e.code === "Escape") { e.preventDefault(); pause(!G.paused); return; } if (e.code === "KeyM") { sound(); return; } if (e.code === "KeyX") { missile(); return; } if (e.code === "KeyC") { check(); return; } }
  if (G.paused) return; if (k || e.code === "ArrowDown") e.preventDefault(); if (k) keys[k] = true; if (k === "fire" && !e.repeat) G.tap = true;   // a quick tap still gets its one round
});
addEventListener("keyup", (e) => { const k = KEYS[e.code]; if (k) { keys[k] = false; if (view === "play" && !G.paused) e.preventDefault(); } });
// mouse: hold the left button on the map to fire
$("map").addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse" || e.button || view !== "play" || G.paused || e.target.closest("button")) return; e.preventDefault(); keys.fire = G.tap = true; });
for (const n of ["pointerup", "pointercancel"]) addEventListener(n, (e) => { if (e.pointerType === "mouse" && !e.button) keys.fire = false; });
addEventListener("blur", () => { if (view === "play") pause(true); }); document.addEventListener("visibilitychange", () => { if (document.hidden && view === "play") pause(true); });
for (const b of document.querySelectorAll("#pad button")) { const k = b.dataset.k, off = () => { keys[k] = false; b.classList.remove("on"); }; b.addEventListener("pointerdown", (e) => { e.preventDefault(); if (k === "missile") missile(); else if (k === "check") check(); else keys[k] = true; b.classList.add("on"); }); for (const n of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(n, off); b.addEventListener("contextmenu", (e) => e.preventDefault()); }
const redraw = () => { if (view === "brief") drawBrief(); if (view === "end") drawEnd(); };
const recolor = () => { readColors(); paint(); redraw(); };
new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); matchMedia("(prefers-color-scheme: dark)").addEventListener("change", recolor); addEventListener("resize", redraw);
let last = 0;
function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min(.05, (t - (last || t)) / 1000); last = t; if (view !== "play") return;
  if (!G.paused) for (let l = dt; l > 1e-6 && view === "play"; l -= 1 / 120) step(Math.min(l, 1 / 120));
  if (view === "play") { draw(); panels(); }
}
sector(0); brief(); requestAnimationFrame(frame); if (document.fonts) document.fonts.ready.then(redraw);
if (SITE) parent.postMessage("vector-ready", "*");
window.vectorIntercept = { get game() { return G; }, get sector() { return S; }, to, turnTo, keys, missile, check, over, step, SECTORS, choose(i) { pick = i; deploy(); }, get view() { return view; } };   // for testing and tuning from the console
}
