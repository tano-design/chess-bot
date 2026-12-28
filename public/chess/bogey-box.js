/*  The Bogey box: three small triangles in a box, pinned bottom right on every page (TanoLLM sits bottom left).
 *  Clicking it opens a menu upwards: site items on every page, chess items only on the page that has the chess board.
 *  embed.js loads this file, so Cargo needs no extra line. Desktop only, like the Bogeys themselves.
 *
 *  The chess side (four-player.js) talks to it through window.__tanoBogeyChess = { out, add: { on, note }, match: { on, note }, run }
 *  plus a "tano-bogeys" event on window. Its Bogeys fly out of window.__tanoBogeys.pad(i) and come home through .land().
 */
const PINK = "#E68DF9", PINK_DARK = "#a24db5";
const FONT = '"Monument Grotesk Variable", "Monument Grotesk", "ABC Monument Grotesk", "Helvetica Neue", Helvetica, Arial, sans-serif';
const EDGE = "1.5rem";            // same as TanoLLM's button
const CHESS_PAGE = "/chess", MATCH_KEY = "tano-bogeys-match";   // "Chess vs Bogeys" opens this page; the chess page sees the key and sets the table up
const GUIDE_MS = 12000;           // how long they stay out before flying back by themselves
// where "Guide me" sends them: link = the address after the slash, say = what the Bogey says
const ROUTES = [
  { link: "espial-industries", say: "Start here" },
  { link: "dewaynes", say: "Newest work" },
  { link: "archive", say: "Everything else" },
];
const TRI = '<svg viewBox="-8 -9 22 18" aria-hidden="true"><polygon points="-7,-8 13,0 -7,8" fill="currentColor"/></svg>';

const css = `
  :host { all: initial; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  .w { --bg: #191919; --fg: #DCDCDC; --mute: #8a8a8a; --edge: rgba(255,255,255,.32); --line: rgba(255,255,255,.14); --pink: ${PINK}; --hover: #404040; --hot: ${PINK};
    position: fixed; right: ${EDGE}; bottom: ${EDGE}; z-index: 2147482000; font: 500 11px/1 ${FONT}; color: var(--fg); -webkit-font-smoothing: antialiased; }
  .w.light { --bg: #D9D9D9; --fg: #191919; --mute: #5f5f5f; --edge: rgba(25,25,25,.32); --line: rgba(25,25,25,.16); --pink: ${PINK_DARK}; --hover: #404040; --hot: #fff; }
  button { all: unset; box-sizing: border-box; cursor: var(--tano-cursor, pointer); }
  .box { position: relative; display: flex; align-items: center; gap: 5px; height: 32px; padding: 0 9px; background: var(--bg); border: 1px solid var(--edge); color: var(--mute); }
  .box:hover, .box:focus-visible, .open .box { color: var(--pink); border-color: var(--pink); }
  .box::after, .it::after { content: ""; position: absolute; inset: 0; pointer-events: none; }
  .box:hover::after, .it:not(:disabled):hover::after { animation: glitch .45s steps(1, end); }
  .pad { display: block; width: 13px; height: 16px; position: relative; }
  .pad svg { position: absolute; left: -1.5px; top: 1.5px; width: 16px; height: 13px; transform: rotate(-90deg); overflow: visible; }
  .pad.out polygon { fill: none; stroke: var(--mute); stroke-width: 1.4; }   /* in use: its slot stays as a grey outline (tano 12-26) */
  .menu { position: absolute; right: 0; bottom: calc(100% + 6px); width: 232px; background: var(--bg); border: 1px solid var(--edge); }
  .menu[hidden] { display: none; }
  .it.top { min-height: 60px; }
  .it.top b { display: block; font: 500 15px/1 ${FONT}; margin-bottom: 7px; }
  .row { display: flex; border-top: 1px solid var(--line); }
  .row .it { width: auto; flex: 1 1 auto; white-space: nowrap; }
  .row .it + .it { border-left: 1px solid var(--line); }
  .it { position: relative; display: flex; justify-content: space-between; align-items: center; gap: 12px; width: 100%; min-height: 32px; padding: 0 10px; font-size: 12px; }
  .it:not(:disabled):hover, .it:focus-visible { background: var(--hover); color: var(--hot); }
  .it:disabled { cursor: default; color: var(--mute); }
  .it small { font: inherit; font-size: 11px; color: var(--mute); white-space: nowrap; }
  .it:not(:disabled):hover small { color: inherit; }
  .sky { position: fixed; inset: 0; pointer-events: none; z-index: 2147481999; }
  .cur { position: absolute; left: 0; top: 0; width: 21px; height: 17px; margin: -8.5px 0 0 -7.2px; color: var(--pink); transform-origin: 7.2px 8.5px; transition: transform .6s cubic-bezier(.6,0,.2,1); }
  .sky.follow .cur { transition: none; }
  .cur svg { display: block; width: 21px; height: 17px; transform-origin: 7.2px 8.5px; transition: transform .22s ease-out; }
  .cur span { position: absolute; left: 20px; top: 0; font: 700 11px/17px ${FONT}; letter-spacing: .04em; text-transform: uppercase; white-space: nowrap; opacity: 0; text-shadow: 0 0 3px var(--bg), 0 0 3px var(--bg), 0 0 2px var(--bg); }
  .cur.there span { opacity: 1; animation: hud .32s steps(1, end) 4; }
  @keyframes hud { 50% { opacity: .15; } }
  @keyframes glitch { 0%, 100% { background: transparent; } 10% { background: rgba(255,255,255,.35); } 20% { background: rgba(0,0,0,.35); } 30% { background: rgba(255,255,255,.3); } 40% { background: rgba(0,0,0,.4); } 52% { background: rgba(255,255,255,.22); } 62% { background: rgba(0,0,0,.35); } 75% { background: rgba(255,255,255,.12); } }
  @media (max-width: 759px), (pointer: coarse) { .w { display: none; } }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`;

const VERSION = new URL(import.meta.url).search;

export function start() {
  if (window.__tanoBogeys) return;
  const host = document.createElement("tano-bogey-box"), root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${css}</style><div class="w"><div class="sky"></div>
    <div class="menu" role="menu" id="m" hidden></div>
    <button class="box" type="button" aria-label="Bogeys" aria-haspopup="menu" aria-expanded="false" aria-controls="m">${`<span class="pad">${TRI}</span>`.repeat(3)}</button></div>`;
  const $ = (q) => root.querySelector(q), wrap = $(".w"), menu = $(".menu"), box = $(".box"), sky = $(".sky"), pads = [...root.querySelectorAll(".pad")];
  const landing = [0, 0, 0];   // Bogeys on their way back into each slot
  let open = false, out = [], fly = null, timer = 0, path = location.pathname, drawn = "";
  window.__tanoBogeys = { pad: (i) => pads[i], land };

  const chess = () => !!document.querySelector("[data-tano-chess]");
  const game = () => (chess() && window.__tanoBogeyChess) || null;
  const slug = (h) => (h || "").replace(/^https?:\/\/[^/]+/, "").replace(/^[/#]+|\/+$/g, "");
  // the text of the first link on screen that goes there (the link's own box can be as wide as its column)
  function target(link) {
    for (const a of document.querySelectorAll("a[href]")) {
      if (slug(a.getAttribute("href")) !== link || !a.textContent.trim()) continue;
      const g = document.createRange(); g.selectNodeContents(a);
      const r = g.getBoundingClientRect();
      if (r.width && r.height && r.top >= 0 && r.bottom <= innerHeight && r.right + 140 < innerWidth) return r;
    }
    return null;
  }
  const routes = () => ROUTES.filter((r) => r.link !== slug(location.pathname) && target(r.link));

  function draw() {
    const g = game();
    pads.forEach((p, i) => {
      p.classList.toggle("out", fly ? fly[i] || landing[i] > 0 : !!(g && g.out[i]) || landing[i] > 0 || out.some((c) => c.pad === i));
    });
    wrap.classList.toggle("light", document.documentElement.getAttribute("data-theme") === "light");
    wrap.classList.toggle("open", open);
    box.setAttribute("aria-expanded", String(open));
    menu.hidden = !open;
    if (!open) { drawn = ""; return; }
    // "This page first" (tano 12-26): the most useful action for this page is large on top, the others share the row below
    const free = pads.some((p) => !p.classList.contains("out")), can = free && routes().length > 0;
    const match = (g && g.match) || { on: true }, add = (g && g.add) || { on: false, note: "4 Player online" };
    const all = {
      guide: out.length ? { act: "home", name: "Call them back", on: true, say: "They're out guiding you" } : { act: "guide", name: "Guide me", on: can, say: can ? "See where to start on this page" : free ? "No links in view" : "All flying" },
      add: chess() && { act: "add", name: "Add Bogey", on: add.on, say: add.on ? "Takes the next open seat" : add.note },
      match: { act: "match", name: "Chess vs Bogeys", short: "Chess", on: match.on, say: match.on ? "You and one Bogey against two" : match.note },
      vector: { act: "vector", name: "Vector Intercept", short: "Intercept", on: true, say: "Six sectors to hold" },
    };
    const order = (chess() ? ["add", "match", "guide", "vector"] : ["guide", "match", "vector"]).map((k) => all[k]);
    const top = order.find((x) => x.on);
    const rest = order.filter((x) => x !== top && (x.on || x === all.guide));   // off items stay out of the way, except Guide me, which every page has
    const btn = (x, cls, inner) => `<button class="it ${cls}" type="button" role="menuitem" data-act="${x.act}"${x.on ? "" : ` disabled title="${x.say}"`}>${inner}</button>`;
    const html = btn(top, "top", `<span><b>${top.name}</b><small>${top.say}</small></span>`) + `<div class="row">${rest.map((x) => btn(x, "", `<span>${x.short || x.name}</span>`)).join("")}</div>`;
    if (html !== drawn) { drawn = html; menu.innerHTML = html; }   // rebuilt only on a change, so a click never lands on a replaced button
  }

  const PAD_SCALE = 16 / 21;   // a Bogey in its slot is a bit smaller than one in the air
  const aim = (c, x, y, k = 1) => { c.x = x; c.y = y; c.el.style.transform = `translate(${x}px, ${y}px) scale(${k})`; };
  const nose = (c, deg) => { c.el.firstElementChild.style.transform = `rotate(${deg}deg)`; };
  const toward = (c, x, y) => nose(c, Math.atan2(y - c.y, x - c.x) * 180 / Math.PI);
  const home = (i) => { const r = pads[i].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2 + 2.2]; };   // the point a parked triangle turns on
  const spot = (r) => [r.right + 22, r.top + r.height / 2];

  function guide() {
    const free = pads.map((p, i) => i).filter((i) => !pads[i].classList.contains("out"));
    routes().slice(0, free.length).forEach((r, n) => {
      const el = document.createElement("div"); el.className = "cur"; el.innerHTML = `${TRI}<span>${r.say}</span>`;
      const c = { el, pad: free[n], link: r.link, x: 0, y: 0, t: [] };
      sky.appendChild(el); aim(c, ...home(c.pad), PAD_SCALE); nose(c, -90); void el.offsetWidth;
      out.push(c);
      const later = (f, ms) => c.t.push(setTimeout(f, ms + n * 160));   // one after the other
      later(() => aim(c, c.x, c.y - 44), 0);                            // straight up out of the box
      later(() => { const t = target(c.link); if (!t) return; const [x, y] = spot(t); toward(c, x, y); aim(c, x, y); }, 480);
      later(() => { nose(c, 180); el.classList.add("there"); }, 1080);
    });
    clearTimeout(timer); timer = setTimeout(recall, GUIDE_MS);
  }
  function recall() {
    clearTimeout(timer); sky.classList.remove("follow");
    const back = out; out = [];
    back.forEach((c, n) => {
      c.t.forEach(clearTimeout);
      const m = new DOMMatrix(getComputedStyle(c.el).transform); c.el.remove();   // where it is right now, even mid-flight
      setTimeout(() => land(c.pad, m.e, m.f, c.el.classList.contains("there") ? 180 : -90), n * 140);
      landing[c.pad]++; setTimeout(() => { landing[c.pad]--; }, n * 140 + 10);   // its slot stays an outline until its turn
    });
    draw();
  }
  // home: one smooth move from (x, y) on screen to over its slot, turning upright on the way, then straight down into it
  function land(i, x, y, ang, { slow = 1, tag = "" } = {}) {
    const [hx, hy] = home(i), up = hy - 40, still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || !pads[i].getClientRects().length) { draw(); return; }
    const el = document.createElement("div"); el.className = "cur"; el.innerHTML = TRI + (tag ? `<span style="opacity:1;left:0;top:-18px">${tag}</span>` : "");
    sky.appendChild(el); landing[i]++; draw();
    const near = (a, b) => b + ((a - b) % 360 + 540) % 360 - 180;   // the same direction, the short way round from b
    const go = near(Math.atan2(up - y, hx - x) * 180 / Math.PI, ang), stand = near(-90, go);
    const far = Math.hypot(hx - x, up - y), t1 = Math.min(1100, 420 + far * .6) * slow, t2 = 560 * slow, T = t1 + t2, at = (px, py, k) => `translate(${px}px, ${py}px) scale(${k})`;
    const f = (k) => k * t1 / T;
    el.animate([
      { transform: at(x, y, 1), offset: 0, easing: "cubic-bezier(.45,0,.25,1)" },
      { transform: at(hx, up, 1), offset: f(1), easing: "cubic-bezier(.35,0,.3,1)" },
      { transform: at(hx, hy, PAD_SCALE), offset: 1 }], { duration: T, fill: "both" });
    el.firstElementChild.animate([
      { transform: `rotate(${ang}deg)`, offset: 0, easing: "ease-out" },
      { transform: `rotate(${go}deg)`, offset: f(.25) },
      { transform: `rotate(${go}deg)`, offset: f(.5), easing: "ease-in-out" },
      { transform: `rotate(${stand}deg)`, offset: f(1) },
      { transform: `rotate(${stand}deg)`, offset: 1 }], { duration: T, fill: "both" });
    setTimeout(() => { landing[i]--; el.remove(); draw(); }, T);
  }
  // stay on the links while the page scrolls
  function follow() {
    if (!out.length) return;
    out.forEach((c) => {
      if (!c.el.classList.contains("there")) return;
      const t = target(c.link); c.el.style.visibility = t ? "" : "hidden";
      if (t) { const [x, y] = spot(t); if (Math.abs(x - c.x) + Math.abs(y - c.y) > .5) { sky.classList.add("follow"); aim(c, x, y); } }
    });
  }

  // a Teams table with all three Bogeys: the chess page sets it up when it sees the key
  function match() {
    try { sessionStorage.setItem(MATCH_KEY, "1"); } catch (e) {}
    if (chess()) window.dispatchEvent(new Event(MATCH_KEY)); else location.href = CHESS_PAGE;
  }
  // Vector Intercept (the vector/ folder, a page of its own): a Bogey lifts out of its slot and the game opens over the site in a frame,
  // so its keys and styles never touch the page underneath. It says "vector-ready" once drawn and "vector-exit" when you leave.
  function intercept() {
    if (fly) return;
    if (out.length) recall();
    const i = Math.max(0, pads.findIndex((p) => !p.classList.contains("out"))), page = document.documentElement, light = page.getAttribute("data-theme") === "light";
    const over = document.createElement("tano-vector"), frame = document.createElement("iframe"), el = document.createElement("div"), c = { el, x: 0, y: 0 }, scroll = page.style.overflow;
    over.style.cssText = `position:fixed;inset:0;z-index:2147483600;background:${light ? "#D9D9D9" : "#191919"};opacity:0;pointer-events:none;transition:opacity .4s;`;
    frame.style.cssText = "display:block;width:100%;height:100%;border:0;"; frame.title = "Vector Intercept";
    frame.src = new URL(`./vector/index.html?site&theme=${light ? "light" : "dark"}${VERSION.replace("?", "&")}`, import.meta.url).href;
    over.append(frame); document.body.append(over); window.dispatchEvent(new Event("tano-vector"));   // chess hides its "Ready up" label
    el.className = "cur"; el.innerHTML = TRI; sky.appendChild(el); aim(c, ...home(i), PAD_SCALE); nose(c, -90); void el.offsetWidth;
    fly = [0, 1, 2].map((n) => n === i || pads[n].classList.contains("out")); draw();
    aim(c, c.x, c.y - 44);
    let ready = false, up = false, done = false;
    const show = () => { if (!ready || !up || done) return; over.style.opacity = 1; over.style.pointerEvents = "auto"; page.style.overflow = "hidden"; frame.focus(); };
    setTimeout(() => { const x = innerWidth / 2, y = innerHeight / 2; toward(c, x, y); aim(c, x, y); }, 420);
    setTimeout(() => { up = true; show(); }, 900);
    const late = setTimeout(() => { if (!ready) { console.warn("[bogeys] Vector Intercept didn't load"); close(); } }, 12000);
    const heard = (e) => { if (e.source !== frame.contentWindow) return; if (e.data === "vector-ready") { ready = true; clearTimeout(late); show(); } if (e.data === "vector-exit") close(); };
    const esc = (e) => { if (e.key === "Escape") close(); };   // only heard here while the game is not open yet
    function close() {
      if (done) return; done = true; clearTimeout(late); window.removeEventListener("message", heard); document.removeEventListener("keydown", esc);
      over.style.opacity = 0; over.style.pointerEvents = "none"; page.style.overflow = scroll; el.remove(); fly = null;
      land(i, innerWidth / 2, innerHeight / 2, 90); setTimeout(() => { over.remove(); window.dispatchEvent(new Event("tano-vector")); }, 420); box.focus({ preventScroll: true });
    }
    window.addEventListener("message", heard); document.addEventListener("keydown", esc);
  }

  const shut = () => { if (open) { open = false; draw(); } };
  box.addEventListener("click", () => { open = !open; draw(); });
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
    const act = b.dataset.act, g = game();
    if (act === "guide") guide(); else if (act === "home") recall(); else if (act === "add" && g) g.run(); else if (act === "match") match(); else if (act === "vector") intercept();
    shut();
  });
  document.addEventListener("pointerdown", (e) => { if (!e.composedPath().includes(host)) shut(); }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && open) { shut(); box.focus(); } });
  window.addEventListener("tano-bogeys", draw);
  window.addEventListener("scroll", follow, { passive: true, capture: true });
  window.addEventListener("resize", follow, { passive: true });
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  // Cargo swaps pages without a reload
  setInterval(() => {
    if (!host.isConnected) document.body.appendChild(host);
    if (path !== location.pathname) { path = location.pathname; shut(); if (out.length) recall(); }
    follow(); draw();
  }, 500);
  document.body.appendChild(host); draw();
}
