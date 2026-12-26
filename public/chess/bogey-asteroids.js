/*  Bogey asteroids: the classic, drawn like a flight HUD. Opened from the Bogey box (bogey-box.js), which loads this file on
 *  the first play. The screen goes dark and everything is drawn in pink (tano 12-26). The three Bogeys in the box are your
 *  three lives: each one flies out of its slot, and the slot stays an outline once it is used.
 */
import "./four-rules.js";   // for the callsigns ("Wraith-03"), the same list as 4 Player
const PINK = "#E68DF9", LINE = PINK, DIM = "rgba(230,141,249,.62)", FAINT = "rgba(230,141,249,.4)";
const FONT = '"Monument Grotesk Variable", "Monument Grotesk", "ABC Monument Grotesk", "Helvetica Neue", Helvetica, Arial, sans-serif';
const HI_KEY = "tano-asteroids-hi";
// feel: change these to tune it (pixels and seconds)
const TURN = 4.4, THRUST = 330, DRAG = .55, SHOT_SPEED = 620, SHOT_LIFE = .95, MAX_SHOTS = 5, SAFE_S = 2.2, LAUNCH_S = 1.35;
const ROCK = { 3: { r: 46, v: 55, pts: 20 }, 2: { r: 25, v: 90, pts: 50 }, 1: { r: 13, v: 130, pts: 100 } };

let playing = false;
// slot(i) = where Bogey i sits on screen, used(i) = it left its slot, refill() = all three are back, onExit(ship) = the one still flying, if any
export function play({ slot = (i) => [innerWidth - 81 + i * 18, innerHeight - 38], used = () => {}, refill = () => {}, onExit = () => {} } = {}) {
  if (playing) return;
  playing = true;
  const host = document.createElement("tano-asteroids"), root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    :host { all: initial; }
    .o { position: fixed; inset: 0; z-index: 2147483600; background: rgba(12,12,12,.96); opacity: 0; transition: opacity .35s; outline: none; cursor: none; }
    .o.on { opacity: 1; }
    canvas { display: block; width: 100%; height: 100%; }
    button { all: unset; position: absolute; left: 1.5rem; bottom: 1.5rem; box-sizing: border-box; height: 32px; padding: 0 12px; border: 1px solid ${FAINT}; font: 500 11px/30px ${FONT}; letter-spacing: .08em; text-transform: uppercase; color: ${PINK}; cursor: pointer; }
    button:hover, button:focus-visible { background: ${PINK}; color: #191919; border-color: ${PINK}; }
    .o:has(button:hover) { cursor: default; }
  </style><div class="o" role="dialog" aria-modal="true" aria-label="Bogey asteroids. Left and right turn, up is thrust, space fires, escape exits." tabindex="-1"><canvas></canvas><button type="button">Exit</button></div>`;
  document.body.appendChild(host);
  const o = root.querySelector(".o"), cv = root.querySelector("canvas"), g = cv.getContext("2d"), was = document.activeElement;
  let W = 0, H = 0, raf = 0, last = 0, clock = 0;
  const fit = () => { const d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); };
  fit(); void o.offsetWidth; o.classList.add("on"); o.focus({ preventScroll: true });

  const rnd = (a, b) => a + Math.random() * (b - a), keys = {};
  let hi = 0; try { hi = +localStorage.getItem(HI_KEY) || 0; } catch (e) {}
  let mode = "ready", paused = false, score = 0, lives = 3, wave = 0, rocks = [], shots = [], bits = [], ship = null, wait = 0, word = null, best = false, call = globalThis.FourRules.drawCalls()[0];

  const rock = (size, x, y) => {
    const a = rnd(0, 7), v = ROCK[size].v * rnd(.7, 1.3), n = 9 + size;
    return { size, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: ROCK[size].r, a: 0, spin: rnd(-.8, .8), pts: Array.from({ length: n }, (_, i) => { const t = i / n * Math.PI * 2, r = rnd(.72, 1.08); return [Math.cos(t) * r, Math.sin(t) * r]; }) };
  };
  const nextWave = () => {
    wave++;
    for (let i = 0; i < Math.min(3 + wave, 9); i++) { const e = Math.random() < .5; rocks.push(rock(3, e ? rnd(0, W) : 0, e ? 0 : rnd(0, H))); }   // they come in from the edges
  };
  // out of the box: straight up from the slot, a swing across the screen, and you have the stick in the middle, nose up
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const launch = () => { const pad = 3 - lives, [x, y] = slot(pad); used(pad); ship = { pad, from: [x, y], out: still ? 1 : 0, x, y, vx: 0, vy: 0, a: -Math.PI / 2, safe: SAFE_S, cool: 0, burn: false, k: .73 }; };
  const fly = (dt) => {
    ship.out = Math.min(1, ship.out + dt / LAUNCH_S);
    const [x0, y0] = ship.from, t = ship.out < .5 ? 2 * ship.out ** 2 : 1 - 2 * (1 - ship.out) ** 2, u = 1 - t;
    const px = [x0, x0, W / 2, W / 2], py = [y0, y0 - H * .5, H / 2 + H * .32, H / 2];
    const at = (p) => u * u * u * p[0] + 3 * u * u * t * p[1] + 3 * u * t * t * p[2] + t * t * t * p[3];
    const go = (p) => u * u * (p[1] - p[0]) + 2 * u * t * (p[2] - p[1]) + t * t * (p[3] - p[2]);
    ship.x = at(px); ship.y = at(py); ship.a = Math.atan2(go(py), go(px)); ship.k = .73 + .27 * Math.min(1, t * 4); ship.burn = true;
  };
  const begin = () => { if (mode === "over") { call = globalThis.FourRules.drawCalls()[0]; refill(); } mode = "play"; score = 0; lives = 3; wave = 0; rocks = []; shots = []; bits = []; best = false; word = null; launch(); nextWave(); };
  const burst = (x, y, n, col) => { for (let i = 0; i < n; i++) { const a = rnd(0, 7), v = rnd(30, 170); bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, a, t: rnd(.35, .9), col }); } };
  const say = (t, x, y) => { word = { t, x, y, left: .8 }; };
  const wrap = (p, m = 0) => { if (p.x < -m) p.x = W + m; else if (p.x > W + m) p.x = -m; if (p.y < -m) p.y = H + m; else if (p.y > H + m) p.y = -m; };

  function step(dt) {
    clock += dt;
    for (const r of rocks) { r.x += r.vx * dt; r.y += r.vy * dt; r.a += r.spin * dt; wrap(r, r.r); }
    for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.t -= dt; }
    bits = bits.filter((b) => b.t > 0);
    if (word && (word.left -= dt) <= 0) word = null;
    if (mode !== "play") return;
    if (ship && ship.out < 1) fly(dt);
    else if (ship) {
      ship.a += ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * TURN * dt;
      ship.burn = !!keys.up;
      if (ship.burn) { ship.vx += Math.cos(ship.a) * THRUST * dt; ship.vy += Math.sin(ship.a) * THRUST * dt; }
      const k = Math.exp(-DRAG * dt); ship.vx *= k; ship.vy *= k;
      ship.x += ship.vx * dt; ship.y += ship.vy * dt; wrap(ship, 8);
      ship.safe -= dt; ship.cool -= dt;
      if (keys.fire && ship.cool <= 0 && shots.length < MAX_SHOTS) {
        ship.cool = .19; if (ship.safe > .2) ship.safe = .2;   // firing drops the cover
        shots.push({ x: ship.x + Math.cos(ship.a) * 16, y: ship.y + Math.sin(ship.a) * 16, vx: ship.vx + Math.cos(ship.a) * SHOT_SPEED, vy: ship.vy + Math.sin(ship.a) * SHOT_SPEED, t: SHOT_LIFE });
      }
    } else if ((wait -= dt) <= 0) {
      // the next Bogey waits until the middle is clear
      if (rocks.every((r) => Math.hypot(r.x - W / 2, r.y - H / 2) > r.r + 90) || wait < -4) launch();
    }
    for (const s of shots) { s.x += s.vx * dt; s.y += s.vy * dt; s.t -= dt; wrap(s); }
    for (const s of shots) {
      const r = s.t > 0 && rocks.find((x) => !x.hit && Math.hypot(x.x - s.x, x.y - s.y) < x.r + 2);
      if (!r) continue;
      s.t = 0; r.hit = true; score += ROCK[r.size].pts; burst(r.x, r.y, 5 + r.size * 2, LINE);
      if (r.size > 1) rocks.push(rock(r.size - 1, r.x, r.y), rock(r.size - 1, r.x, r.y)); else say("Splash", r.x, r.y);
    }
    shots = shots.filter((s) => s.t > 0); rocks = rocks.filter((r) => !r.hit);
    if (ship && ship.out >= 1 && ship.safe <= 0 && rocks.some((r) => Math.hypot(r.x - ship.x, r.y - ship.y) < r.r * .92 + 7)) {
      burst(ship.x, ship.y, 22, PINK); say("Eject", ship.x, ship.y); ship = null; lives--; wait = 1.3;
      if (!lives) { mode = "over"; wait = 1; if (score > hi) { hi = score; best = true; try { localStorage.setItem(HI_KEY, hi); } catch (e) {} } }
    }
    if (!rocks.length && mode === "play") { nextWave(); say("Wave " + wave, W / 2, H / 2 - 60); }
  }

  const text = (t, x, y, { size = 11, col = LINE, align = "left", bold = 500 } = {}) => {
    g.font = `${bold} ${size}px ${FONT}`; g.textAlign = align; g.fillStyle = col; if ("letterSpacing" in g) g.letterSpacing = size * .08 + "px"; g.fillText(t.toUpperCase(), x, y);
  };
  const tri = (x, y, a, s) => {
    g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(-7 * s, -8 * s); g.lineTo(13 * s, 0); g.lineTo(-7 * s, 8 * s); g.closePath();
    g.fillStyle = PINK; g.fill();
    g.restore();
  };
  const hud = (n, len) => String(n).padStart(len, "0");
  function draw() {
    g.clearRect(0, 0, W, H);
    const m = 24, c = 14;
    // frame corners and a faint center mark
    g.strokeStyle = FAINT; g.lineWidth = 1; g.beginPath();
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1]]) { g.moveTo(x + sx * c, y + .5); g.lineTo(x + .5, y + .5); g.lineTo(x + .5, y + sy * c); }
    g.stroke();
    if (mode === "play") { g.strokeStyle = "rgba(230,141,249,.2)"; g.beginPath(); g.moveTo(W / 2 - 7, H / 2); g.lineTo(W / 2 + 7, H / 2); g.moveTo(W / 2, H / 2 - 7); g.lineTo(W / 2, H / 2 + 7); g.stroke(); }
    // rocks
    g.strokeStyle = LINE; g.lineWidth = 1.25; g.lineJoin = "miter";
    for (const r of rocks) { g.save(); g.translate(r.x, r.y); g.rotate(r.a); g.beginPath(); r.pts.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x * r.r, y * r.r)); g.closePath(); g.stroke(); g.restore(); }
    for (const b of bits) { g.globalAlpha = Math.min(1, b.t * 2); g.strokeStyle = b.col; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x + Math.cos(b.a) * 5, b.y + Math.sin(b.a) * 5); g.stroke(); }
    g.globalAlpha = 1; g.fillStyle = PINK;
    for (const s of shots) g.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
    if (ship && !(ship.out >= 1 && ship.safe > 0 && clock * 8 % 2 < 1)) {
      if (ship.burn && clock * 30 % 2 < 1.3) { g.save(); g.translate(ship.x, ship.y); g.rotate(ship.a); g.scale(ship.k, ship.k); g.strokeStyle = PINK; g.beginPath(); g.moveTo(-9, -4); g.lineTo(-20, 0); g.lineTo(-9, 4); g.stroke(); g.restore(); }
      tri(ship.x, ship.y, ship.a, ship.k);
    }
    if (ship && ship.out > .15 && ship.safe > 0) text(call, ship.x + 20, ship.y - 12, { bold: 700 });   // named until the cover drops
    if (word && word.left * 12 % 2 > .5) text(word.t, word.x, word.y - 16, { col: PINK, align: "center", bold: 700 });
    // readouts
    const x = m + 14, y = m + 22;
    text("Score", x, y, { col: DIM }); text(hud(score, 6), x, y + 22, { size: 20 });
    if (mode !== "ready") { text(call, W / 2, y, { align: "center", bold: 700 }); text("Wave " + hud(Math.max(1, wave), 2), W / 2, y + 18, { col: DIM, align: "center" }); }
    text("Best", W - x, y, { col: DIM, align: "right" }); text(hud(Math.max(hi, score), 6), W - x, y + 22, { size: 20, align: "right" });
    const blink = clock * 1.6 % 2 < 1.3, mid = H / 2;
    if (paused) { text("Paused", W / 2, mid - 30, { size: 20, align: "center", bold: 700 }); text("Press space to resume", W / 2, mid + 30, { align: "center", col: PINK }); }
    else if (mode === "ready") {
      text("Bogey asteroids", W / 2, mid - 54, { size: 28, align: "center", bold: 700 });
      text("Callsign " + call, W / 2, mid - 84, { align: "center", col: DIM });
      text("\u2190 \u2192 turn     \u2191 thrust     Space fire     Esc exit", W / 2, mid - 18, { align: "center", col: DIM });
      if (blink) text("Press space to launch", W / 2, mid + 30, { align: "center", col: PINK, bold: 700 });
    } else if (mode === "over") {
      text("All Bogeys down", W / 2, mid - 54, { size: 28, align: "center", bold: 700 });
      text((best ? "New best  " : "Score  ") + hud(score, 6), W / 2, mid - 18, { size: 14, align: "center", col: best ? PINK : LINE });
      if (wait <= 0 && blink) text("Press space to fly again", W / 2, mid + 30, { align: "center", col: PINK, bold: 700 });
    }
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.05, (t - (last || t)) / 1000); last = t;
    if (!paused) { if (mode === "over") wait -= dt; for (let left = dt; left > 0; left -= 1 / 120) step(Math.min(left, 1 / 120)); }
    draw();
  }
  const KEYS = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", Space: "fire" };
  const key = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = KEYS[e.code], down = e.type === "keydown";
    if (down && e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); exit(); return; }
    if (e.key === "Tab" || (e.key === "Enter" && root.activeElement)) { if (e.key === "Tab" && down) { e.preventDefault(); (root.activeElement && root.activeElement.tagName === "BUTTON" ? o : root.querySelector("button")).focus(); } return; }
    e.stopImmediatePropagation();   // the page (chess move review, chat) must not react while you fly
    if (!k && e.code !== "ArrowDown") return;
    e.preventDefault();
    if (down && k === "fire" && !e.repeat) {
      if (paused) { paused = false; return; }
      if (mode === "ready" || (mode === "over" && wait <= 0)) { begin(); return; }
    }
    if (k) keys[k] = down;
  };
  const away = () => { for (const k in keys) keys[k] = false; if (mode === "play") paused = true; };
  const hold = (e) => e.preventDefault();   // the page behind stays where it is
  const vis = () => { if (document.hidden) away(); };
  function exit() {
    cancelAnimationFrame(raf); playing = false;
    window.removeEventListener("keydown", key, true); window.removeEventListener("keyup", key, true); window.removeEventListener("blur", away); window.removeEventListener("resize", fit); document.removeEventListener("visibilitychange", vis);
    o.classList.remove("on"); o.style.pointerEvents = "none"; setTimeout(() => host.remove(), 380);
    if (was && was.focus) was.focus({ preventScroll: true });
    onExit(ship && { pad: ship.pad, x: ship.x, y: ship.y, ang: ship.a * 180 / Math.PI });
  }
  window.addEventListener("keydown", key, true); window.addEventListener("keyup", key, true); window.addEventListener("blur", away); window.addEventListener("resize", fit); document.addEventListener("visibilitychange", vis);
  o.addEventListener("wheel", hold, { passive: false });
  root.querySelector("button").addEventListener("click", exit);
  for (let i = 0; i < 5; i++) rocks.push(rock(3, rnd(0, W), rnd(0, H)));   // drifting behind the title
  raf = requestAnimationFrame(frame);
}
