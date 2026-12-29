// TANOMATE 4 Player (in testing). Downloaded only when someone picks 4 Player in the Mode list,
// so nobody else pays for it. Two teams of two (South + North vs West + East) on a 14x14 board.
//   Local: pass-and-play on one device, the board turns (quick fade) to whoever is up.
//   Online: the host creates a table, picks a color and sends one invite link (tanodsgn.com/chess#4p=<id>).
//           Friends pick a free color, everyone taps Ready, a random player moves first, all four vote for a rematch.
//           Moves are checked by the server (api/4p.js, same rules file as here) and the page polls for changes.
import "./four-rules.js";
const R = globalThis.FourRules;

// ── settings ────────────────────────────────────────────────────────────────
// colors per theme: [color, name]. The names are for screen readers only: on screen a player is just their color swatch
// (tano: no color names, keep the interface as simple as possible). Free for all: four different colors
const SEAT_COLORS = {
  dark:  { S: ["#d3cdc0", "Bone"],  N: ["#6d9fca", "Steel blue"], W: ["#e0822a", "Orange"], E: ["#80903f", "Olive"] },
  light: { S: ["#ffffff", "White"], N: ["#74a9d4", "Steel blue"], W: ["#ee8c30", "Orange"], E: ["#7f9139", "Olive"] },
};
// teams: two shades per team so partners read as a pair (tano): oranges (South + North) vs olives (West + East)
const TEAM_COLORS = {
  dark:  { S: ["#efa65c", "Light orange"], N: ["#bd611a", "Dark orange"], W: ["#a4c05e", "Light olive"], E: ["#64793a", "Dark olive"] },
  light: { S: ["#f3a050", "Light orange"], N: ["#c05a12", "Dark orange"], W: ["#a6bd52", "Light olive"], E: ["#66792e", "Dark olive"] },
};
// color themes (tano 2026-12-19): one word each, and every word has a Teams set and a Free for all set. Cosmetic only.
// Picked with the word + arrows flush in the board's bottom-right corner (the mirror of - / + in the top-left); once the
// game starts the arrows fade and the word stays as a grey label. Online the host picks for the whole table.
// Order: Teams names, Teams on the dark site, Teams on the light site, then the same three for Free for all.
// The light site has its own richer colors: lightening the dark ones washed them out on the pale board (tano 12-26).
// Checked for every set: each color clear of the board and of knocked-out grey, and no two seats too close to tell apart.
// Standard keeps the hand-tuned colors above. Never a neutral grey: grey means knocked out. Same keys as lib/four-table.js
const THEME_SETS = [
  ["standard", "Standard"],
  ["signal", "Signal", ["Light orange", "Dark orange", "Light steel", "Dark steel"], ["#f2a65a", "#c4601a", "#a3c0d8", "#55799a"], ["#f0a04e", "#b9560f", "#79b1e4", "#416d97"],
    ["White", "Red", "Green", "Amber"], ["#ece7dc", "#e2533f", "#45b58a", "#f0b13a"], ["#ffffff", "#d94a38", "#36a67c", "#eda52a"]],
  ["hazard", "Hazard", ["Light yellow", "Dark yellow", "Light bone", "Dark bone"], ["#f2c71e", "#947000", "#e8e3da", "#b09c90"], ["#f5c400", "#dc6803", "#fffaf0", "#9a8468"],
    ["Yellow", "Orange", "White", "Teal"], ["#eccb4c", "#e8692e", "#f1f1f1", "#3e9ea6"], ["#edbd14", "#df5c1c", "#ffffff", "#2b8e97"]],
  ["arctic", "Arctic", ["Light ice", "Dark ice", "Light frost", "Dark frost"], ["#86e0f4", "#2c92b4", "#c8b8fa", "#7f6bd0"], ["#6fd0ea", "#1c7a99", "#b7a3f2", "#6d58c4"],
    ["White", "Ice", "Cobalt", "Frost"], ["#f6f6f0", "#74d6ee", "#4a78e2", "#b794ee"], ["#ffffff", "#54c4e0", "#3a63cc", "#a67ee4"]],
  ["neon", "Neon", ["Light green", "Dark green", "Light violet", "Dark violet"], ["#80ecd0", "#2ea88a", "#bda4ff", "#8560e6"], ["#58dbb9", "#1d8c70", "#b592ff", "#7350d8"],
    ["Cyan", "Violet", "Lime", "Coral"], ["#62e1ef", "#b385ff", "#b9e04c", "#ff8a66"], ["#38cde0", "#a068f2", "#9cca2c", "#ff7a52"]],
  ["ember", "Ember", ["Light gold", "Dark gold", "Light red", "Dark red"], ["#f5c542", "#ab8412", "#f07c62", "#c24a34"], ["#f0b92e", "#957010", "#ec7459", "#b43f2a"],
    ["Gold", "Orange", "Red", "Bone"], ["#f5cb52", "#ea7f24", "#d03e3a", "#e8e4dc"], ["#f0be34", "#e2701a", "#bf2f30", "#fffaf0"]],
];
// a piece color used as text (the move list): pushed toward black or white until it reads on the page (4.5:1)
const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
const INK = new Map();
function inkOn(hex, light) {
  const key = hex + light; if (INK.has(key)) return INK.get(key);
  const bg = lum(light ? "#d9d9d9" : "#191919"), to = light ? 0 : 255; let c = hex;
  for (let t = 0; t <= 1; t += .05) {
    c = "#" + [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (to - v) * t).toString(16).padStart(2, "0"); }).join("");
    const l = lum(c); if ((Math.max(l, bg) + .05) / (Math.min(l, bg) + .05) >= 4.5) break;
  }
  INK.set(key, c); return c;
}
const set4 = (cols, names) => Object.fromEntries(["S", "N", "W", "E"].map((s, i) => [s, [cols[i], names[i]]]));
const THEMES = {};
for (const [k, name, tn, td, tl, fn, fd, fl] of THEME_SETS) THEMES[k] = k === "standard" ? { name, teams: TEAM_COLORS, ffa: SEAT_COLORS }
  : { name, teams: { dark: set4(td, tn), light: set4(tl, tn) }, ffa: { dark: set4(fd, fn), light: set4(fl, fn) } };
const THEME_KEYS = THEME_SETS.map((t) => t[0]), THEME_KEY = "tanomate-4p-theme";
const OUTLINE = { dark: "#0e0e0e", light: "#191919" };
const KING_CROSS = { light: "#191919" };   // light mode: every king's cross is solid black, same as the 2 player board (tano). Dark: cross = body color
const DEAD = { dark: "#4a4a4c", light: "#b3b3b3" };       // free for all: a knocked-out player's pieces turn grey (anyone can take them)
const CLOCK_NAME = (k) => ({ "5+3": "Blitz 5+3", "10+5": "Rapid 10+5", "15+10": "Classic 15+10" })[k] || "No clock";   // clock picker (tano picked option C: same menu as Online / Local)
const PAUSE_ICON = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><rect x="2" y="1" width="3" height="10" fill="currentColor"/><rect x="7" y="1" width="3" height="10" fill="currentColor"/></svg>';
const PLAY_ICON = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M3 1 L11 6 L3 11 Z" fill="currentColor"/></svg>';
const LEVEL_NAMES = { rookie: "Rookie", veteran: "Veteran", ace: "Ace" };   // Bogey difficulty (same keys as lib/four-table.js)
const BOGEY_MAX = 3;
const FLY_MS = 960;   // how long a Bogey takes to carry a piece to its square (same as BOGEY_FLY_MS in lib/four-table.js)
const BOGEY_MARK = '<svg viewBox="-8 -9 22 18" aria-hidden="true"><polygon points="-7,-8 13,0 -7,8" fill="currentColor"/></svg>';   // the Bogey: the pink triangle from the site's Bogeys
const DOTS = '<svg viewBox="0 0 14 4" aria-hidden="true"><circle cx="2" cy="2" r="1.6" fill="currentColor"/><circle cx="7" cy="2" r="1.6" fill="currentColor"/><circle cx="12" cy="2" r="1.6" fill="currentColor"/></svg>';
const OUT_WORD = { mate: "Mated", stalemate: "Stuck", resign: "Resigned", kingtaken: "King taken", kicked: "Kicked", time: "Time" };   // piece outline, same as the 2 player board
// names: random callsigns per table (R.CALLSIGNS, tano). Teams: call[0] = S + N, call[1] = W + E. Free for all: call[i] = seat SEATS[i]
const ROT = { S: 0, W: -90, N: -180, E: -270 };          // board turn so that seat sits at the bottom
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const POLL_MS = 1500, POLL_HIDDEN_MS = 6000, POLL_LIVE_MS = 10000;   // with a live socket, polling is only a safety net             // online: how often to check for moves (tab visible / hidden)
const LOCAL_KEY = "tanomate-4p-local", PREF_KEY = "tanomate-4p";
const PIECE_PAD = 60;
// how a game ends (tano 12-26): the beaten king blinks, its team fades to grey, the winners' king squares blink pink, then the card
const LOSE_BLINK_MS = 280, LOSE_BLINKS = 4, FADE_MS = 800, OVER_PAUSE_MS = 1000;
const PASS_MS = 1500;   // the winning Bogeys' flyover, after the kings blink
const BINGO_AT = 4;   // a Bogey down to this many pieces (king included) flies on its last fuel

const css = (o) => `
  .wrap .f4-panel > *, .wrap .f4-mv > * { order: 0; }
  .wrap .f4-panel [hidden], .wrap .f4-mv[hidden] { display: none !important; }
  .f4-panel { order: 6; display: flex; flex-direction: column; gap: 1.1rem; min-width: 0; }
  .f4-mv { order: 9; }
  /* 4 Player board is 14 squares wide, so it gets more room than the 8x8 board: as big as the column and the window allow (tano) */
  @container (min-width: ${o.twoColAt}px) { .wrap.four .layout { grid-template-columns: minmax(0, ${o.board4Max}) minmax(300px, 340px); } }
  .f4-box { position: relative; width: 100%; max-width: ${o.board4Max}; aspect-ratio: 1; flex: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  @media (max-width: ${o.phoneMax}px) {   /* phones: the board runs edge to edge, past the page padding */
    .f4-box { width: calc(100% + 2 * ${o.sidePad}); max-width: none; margin-inline: calc(-1 * ${o.sidePad}); }
  }
  .f4-board { position: absolute; inset: 0; display: grid; grid-template: repeat(14, 1fr) / repeat(14, 1fr); transition: transform .6s cubic-bezier(.6,0,.2,1); }
  /* speed: the drifting hatch is ONE layer under the whole cross-shaped board, moved with a GPU transform, instead of
     100 dark squares each repainting an animated background every frame. Light squares cover it; dark squares are see-through */
  .f4-bg { position: absolute; inset: 0; overflow: hidden; pointer-events: none; background: var(--sq-dark);
    clip-path: polygon(21.43% 0, 78.57% 0, 78.57% 21.43%, 100% 21.43%, 100% 78.57%, 78.57% 78.57%, 78.57% 100%, 21.43% 100%, 21.43% 78.57%, 0 78.57%, 0 21.43%, 21.43% 21.43%); }
  .f4-bg i { position: absolute; top: 0; bottom: 0; left: -${o.hatchTile}px; right: 0; will-change: transform;
    background: repeating-linear-gradient(135deg, var(--sq-hatch) 0 1px, transparent 1px 6px) 0 0 / ${o.hatchTile}px ${o.hatchTile}px;
    animation: f4-drift ${o.hatchS}s linear infinite; }
  @keyframes f4-drift { to { transform: translateX(${o.hatchTile}px); } }
  .f4-sq { position: relative; background: var(--sq-light); box-shadow: inset 0 0 0 .5px var(--line); }
  /* local: passing the device fades the board out, turns it while hidden, fades back in (tano: the spin was disorienting) */
  .f4-board { transition: opacity .16s ease; }
  .f4-box.f4-swap .f4-board { opacity: 0; }
  .f4-box.f4-instant .f4-board, .f4-box.f4-instant .f4-sq svg { transition: opacity .16s ease; }
  /* online, your move: a pink frame pulses around the board until you move (tano: the dot alone was easy to miss) */
  /* no pink board outline on your move any more (tano 2026-12-19); the band in your color + "Your move" carries it */
  @keyframes f4-turn { 0%, 100% { opacity: 1; } 50% { opacity: .25; } }
  .status .main.f4-you { color: var(--pink); }
  .light .status .main.f4-you { color: var(--pink-dark); }
  /* board size: - / + under the board, right side. Default = biggest that fits the screen */
  /* - / + sit inside the board's empty bottom-left corner: left and bottom edges flush with the board's edges (tano); + on top */
  /* - / + live in the board's empty top-left corner and move with it. Always on show, hairline and no fill like the (i) (tano 12-26) */
  .f4-info { all: unset; position: absolute; left: 0; bottom: 0; width: 16px; height: 16px; z-index: 7; box-shadow: inset 0 0 0 1px var(--btn-line); color: var(--fg); cursor: var(--tano-cursor, pointer); }
  .f4-info::before { content: ""; position: absolute; inset: -8px; }   /* bigger tap target, invisible */
  .f4-info svg { display: block; width: 16px; height: 16px; }
  .f4-info:focus-visible { outline: 1px solid var(--strong); outline-offset: 3px; }
  .f4-zoom { position: absolute; left: 0; top: 0; display: flex; gap: 6px; z-index: 5; transition: opacity .2s; }
  .f4-zoom button { position: relative; width: 16px; height: 16px; background: none; box-shadow: inset 0 0 0 1px var(--btn-line); color: var(--fg); display: grid; place-items: center; }
  .f4-zoom button::before { content: ""; position: absolute; inset: -6px; }   /* bigger tap target, invisible */
  .f4-zoom button:disabled { opacity: .35; }
  @media (hover: hover) { .f4-zoom button:not(:disabled):hover, .f4-thm button:not(:disabled):hover { box-shadow: inset 0 0 0 1px var(--strong); color: var(--strong); } }
  .f4-zoom button:not(:disabled):active, .f4-thm button:not(:disabled):active { background: var(--field); }
  .f4-zoom svg { width: 12px; height: 12px; display: block; }
  /* color theme: flush bottom-right, the mirror of - / + (top-left). A box the size of the 3x3 empty corner, so it never
     runs into the back rank; when the board is small (phones) the word sits above the arrows */
  .f4-thm { position: absolute; right: 0; bottom: 0; width: calc(300% / 14); height: calc(300% / 14); z-index: 5; container-type: size; pointer-events: none; }
  .f4-thm .in { position: absolute; right: 0; bottom: 0; display: flex; align-items: center; gap: 6px; pointer-events: auto; }
  .f4-thm .w { font: 500 ${o.small}/16px ${o.mono}; letter-spacing: .04em; text-transform: uppercase; color: var(--fg); white-space: nowrap; transition: color .3s; user-select: none; -webkit-user-select: none; }
  .f4-thm .b { display: flex; gap: 6px; max-width: 40px; overflow: visible; transition: max-width .35s ease, opacity .2s ease, margin .35s ease; }
  .f4-thm button { position: relative; width: 16px; height: 16px; background: none; box-shadow: inset 0 0 0 1px var(--btn-line); color: var(--fg); display: grid; place-items: center; flex: none; }
  .f4-info:hover { box-shadow: inset 0 0 0 1px var(--strong); }
  .f4-thm button::before { content: ""; position: absolute; inset: -6px; }   /* bigger tap target, invisible */
  .f4-thm svg { width: 10px; height: 10px; display: block; }
  .f4-thm.lk .b { max-width: 0; opacity: 0; margin-left: -6px; overflow: hidden; pointer-events: none; }   /* game on: arrows go, the word slides flush right */
  .f4-thm.lk .w { color: var(--mute); }
  .f4-board.f4-tpk .f4-sq svg { animation: f4-tpeek .32s steps(1, end); }   /* colors flick on, like the capture glitch */
  @keyframes f4-tpeek { 0% { opacity: .2; } 30% { opacity: 1; } 50% { opacity: .35; } 70% { opacity: 1; } 85% { opacity: .6; } 100% { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .f4-board.f4-tpk .f4-sq svg { animation: none; } }
  @container (max-width: 120px) { .f4-thm .w { font-size: 9px; line-height: 12px; letter-spacing: .02em; } .f4-thm .in { flex-direction: column; align-items: flex-end; gap: 4px; } .f4-thm.lk .b { margin-left: 0; max-height: 0; } }
  @media (prefers-reduced-motion: reduce) { .f4-thm .b, .f4-thm .w { transition: none; } }
  /* phones: the board stays edge to edge, but - / + and the theme picker step in from the screen edge by the page padding (tano) */
  @media (max-width: ${o.phoneMax}px) {
    .f4-zoom { left: ${o.sidePad}; top: ${o.sidePad}; }
    .f4-info { left: ${o.sidePad}; bottom: ${o.sidePad}; }
    .f4-thm .in { right: ${o.sidePad}; bottom: ${o.sidePad}; }
  }
  @media (max-width: 359px) {   /* very narrow phones: less inset, so the theme word stays inside its empty corner */
    .f4-zoom { left: 12px; top: 12px; }
    .f4-info { left: 12px; bottom: 12px; }
    .f4-thm .in { right: 12px; bottom: 12px; }
  }
  .f4-sq.f4d { background: transparent; }
  .f4-sq.f4v { cursor: pointer; }
  .f4-sq svg { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 2; pointer-events: none; transition: transform .6s cubic-bezier(.6,0,.2,1); }
  .f4-sq.f4last::before, .f4-sq.f4chk::before { content: ""; position: absolute; inset: 0; pointer-events: none; }
  .f4-sq.f4last::before { background: color-mix(in srgb, var(--pink) 30%, transparent); }
  .f4-sq.f4chk::before { background: radial-gradient(circle, var(--pink) 0%, color-mix(in srgb, var(--pink) 45%, transparent) 45%, transparent 72%); animation: check-pulse ${o.checkS}s ease-in-out infinite; }
  .f4-sq.f4sel::after, .f4-sq.f4take::after { content: ""; position: absolute; inset: 0; z-index: 3; pointer-events: none; --c: var(--pink); --k: 2px; --len: 18%;
    background:
      linear-gradient(var(--c), var(--c)) top left / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) top left / var(--k) var(--len) no-repeat,
      linear-gradient(var(--c), var(--c)) top right / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) top right / var(--k) var(--len) no-repeat,
      linear-gradient(var(--c), var(--c)) bottom left / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) bottom left / var(--k) var(--len) no-repeat,
      linear-gradient(var(--c), var(--c)) bottom right / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) bottom right / var(--k) var(--len) no-repeat; }
  .f4-sq.f4hint::after { content: ""; position: absolute; inset: 0; z-index: 3; pointer-events: none;
    background: linear-gradient(var(--pink), var(--pink)) center / 20% 2px no-repeat, linear-gradient(var(--pink), var(--pink)) center / 2px 20% no-repeat; }
  @media (prefers-reduced-motion: reduce) { .f4-bg i, .f4-sq.f4chk::before { animation: none; } .f4-board, .f4-sq svg { transition: none; } }
  .f4-note .tag { font: inherit; }
  /* start flow: Local / Online panels (same look as the Mode panels); the picked one drops its Teams / Free for all options */
  .f4-setup { display: grid; gap: 6px; }
  .f4-setup [hidden] { display: none !important; }
  .f4-slist { display: grid; max-width: none; }
  /* Teams / Free for all drop down under their row. 10px clear above and below; right padding so the highlight stops short of the edge (tano) */
  .f4-sub { display: grid; border-top: 1px solid var(--btn-line); padding: 10px 6px 10px 26px; position: relative; }
  /* bracket: its ticks point at the vertical center of the first and last option (set in draw) */
  .f4-sub::before { content: ""; position: absolute; left: 12px; top: var(--bt, 10px); bottom: var(--bb, 10px); width: 6px; border: 1px solid var(--btn-line); border-right: 0; background: var(--st, none); }
  .f4-wopt .nm { justify-content: space-between; }
  .f4-rv { display: inline-flex; align-items: center; gap: .5rem; font: 500 ${o.small}/1 ${o.mono}; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); }
  .f4-chev { width: 10px; height: 10px; }
  .f4-wopt[aria-expanded="true"] .f4-chev { transform: scaleY(-1); }
  .f4-sub + .mode-opt { border-top: 1px solid var(--btn-line); }
  .f4-sub .f4-ropt { padding: .5rem .8rem; border: 0; }
  .f4-sub .f4-ropt + .f4-ropt { border-top: 0; }
  .f4-ropt:disabled { opacity: .4; cursor: default; }
  /* Teams / Free for all: a circle on the right that fills with a check when picked (tano: selected state must be obvious) */
  .f4-ropt { grid-template-columns: 1fr auto; column-gap: .8rem; }
  .f4-ropt .nm, .f4-ropt .ds { grid-column: 1; }
  .f4-ropt .ck { grid-column: 2; grid-row: 1 / span 2; align-self: center; width: 18px; height: 18px; border-radius: 50%; box-shadow: inset 0 0 0 1px var(--btn-line); display: grid; place-items: center; position: relative; z-index: 1; }
  .f4-ropt .ck svg { width: 10px; height: 10px; display: block; opacity: 0; }
  .f4-ropt[aria-pressed="true"] .ck { background: var(--strong); box-shadow: none; }
  .f4-ropt[aria-pressed="true"] .ck svg { opacity: 1; color: var(--bg); }
  /* host: a small crown after their name (online) */
  .f4-crown { display: inline-block; width: 14px; height: 11px; margin-left: .4rem; vertical-align: .05em; color: var(--pink); }
  .light .f4-crown { color: var(--pink-dark); }
  /* captures: the taken piece tears apart, same effect as the 2 player board (.kill / kill-tear come from the main styles) */
  .f4-sq.f4flash::after { content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 1; animation: kill-flash ${o.killMs}ms steps(1, end) both; }
  .f4-sq .kill > .pc svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  .f4-ropt:disabled::after { animation: none !important; }
  /* Teams / FFA: a soft fade on hover instead of the glitch (tano) */
  .f4-ropt::after, .f4-ropt:hover::after, .light .f4-ropt:hover::after { animation: none !important; }
  .f4-ropt { transition: background-color .22s ease; }
  .f4-ropt:not(:disabled):hover { background-color: color-mix(in srgb, var(--strong) 7%, transparent); }
  .f4-note { color: var(--mute); }
  .f4-i { all: unset; position: relative; display: inline-block; width: 14px; height: 14px; margin-left: .55rem; color: var(--mute); cursor: var(--tano-cursor, pointer); vertical-align: -2px; vertical-align: calc(.5cap - 7px); }
  .status .sub:empty { min-height: 0; }
  .f4-i::before { content: ""; position: absolute; inset: -10px; }   /* bigger tap target */
  .f4-i svg { display: block; width: 14px; height: 14px; }
  .f4-i:hover { color: var(--strong); }
  .f4-i:focus-visible { outline: 1px solid var(--strong); outline-offset: 3px; }
  .f4-rules { position: absolute; inset: 0; z-index: 6; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; padding: 30px 12px; box-sizing: border-box; background: color-mix(in srgb, var(--bg) 70%, transparent); }
  .f4-rules .card { position: relative; display: grid; gap: .9rem; box-sizing: border-box; width: 100%; max-width: 440px; max-height: 100%; overflow-y: auto; scrollbar-width: none; background: var(--bg); border: 1px solid var(--btn-line); padding: .9rem 1rem; line-height: 1.35; text-align: left; }
  .f4-rules[hidden], .f4-rules [hidden] { display: none; }
  .f4-rules .x { all: unset; position: absolute; top: .65rem; right: .65rem; width: 10px; height: 10px; color: var(--mute); cursor: var(--tano-cursor, pointer); }   /* plain grey x (tano); the whole card still closes on a tap */
  .f4-rules .x::before { content: ""; position: absolute; inset: -9px; }
  .f4-rules .x svg { display: block; width: 100%; height: 100%; }
  .f4-rules .x:hover, .f4-rules .x:active, .f4-rules .x:focus-visible { color: var(--strong); }
  .f4-rules h4 { margin: 0 0 .55rem; font: 700 ${o.small}/1.2 ${o.mono}; letter-spacing: .04em; text-transform: uppercase; color: var(--strong); }
  .f4-rules p { margin: 0; color: var(--mute); font-size: inherit; line-height: inherit; text-wrap: pretty; }
  .f4-rules p + p { margin-top: .35rem; }
  @media (max-width: 759px) {   /* phones: the board is small, so tighter type, and the card stops above the (i) */
    .f4-rules { padding: 6px 10px; z-index: 8; }   /* phones: the card needs the whole board, so it covers the corner button too */
    .f4-rules .card { max-width: none; gap: .5rem; padding: .5rem .7rem; font-size: 12px; line-height: 1.27; }
    .f4-rules h4 { font-size: 11px; margin-bottom: .35rem; }
    .f4-rules p + p { margin-top: .25rem; }
  }
  .f4-seats { display: grid; border: 1px solid var(--btn-line); }
  .f4-seat { display: flex; align-items: center; gap: .7rem; padding: .55rem .8rem; min-height: 2.6rem; }
  .f4-seat + .f4-seat { border-top: 1px solid var(--line); }
  .f4-seat .sw { width: 12px; height: 12px; flex: none; }
  .f4-seat .nm { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* Monument carries tall space above its capitals, so trim each label to cap height and it centres on the icon and row (tano 12-26).
     The matching padding / margin keeps descenders inside the ellipsis clip */
  .f4-seat .nm, .f4-seat .st, .f4-seat .clk { line-height: 1.2; text-box: trim-both cap alphabetic; padding: .35em 0; margin-top: -.35em; margin-bottom: -.35em; }
  .f4-seat .st { font: 500 ${o.small}/1 ${o.mono}; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); white-space: nowrap; }
  .f4-seat .st.you { color: var(--pink); }
  /* chess clock: time left in each seat row; the ticking one is bright, yours goes pink under 30s */
  .f4-seat .clk { font: 500 ${o.small}/1 ${o.num || o.mono}; letter-spacing: .04em; color: var(--mute); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .f4-seat .clk.run, .f4-band .clk.run { color: var(--strong); }
  .f4-seat .clk.low, .f4-band .clk.low { color: var(--pink); }
  .light .f4-seat .clk.low, .light .f4-band .clk.low { color: var(--pink-dark); }
  .f4-band .tms { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; margin-top: 5px; }
  .f4-band .tms[hidden] { display: none; }
  .f4-band .clk { font: 500 ${o.small}/1 ${o.num || o.mono}; letter-spacing: .04em; color: var(--mute); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .f4-clock { display: block; }
  .f4-copt { padding-block: .6rem !important; }
  .f4-seat .clk { margin-left: auto; }
  .f4-seat .clk + .st, .f4-seat .clk + .f4-km { margin-left: .2rem; }
  .light .f4-seat .st.you { color: var(--pink-dark); }
  /* whose move: a pink dot on the right, it walks down the list one row per move */
  /* Bogeys (bot players): a pink triangle in the row, and on the board a cursor that carries their pieces (tano 12-25) */
  .f4-seat .nm.bg { color: var(--pink); }
  .light .f4-seat .nm.bg { color: var(--pink-dark); }
  .f4-seat .clk + .f4-km, .f4-seat .st + .f4-km { margin-left: .2rem; }
  .f4-seat .f4-km { margin-left: auto; }
  .f4-seat .st ~ .f4-km, .f4-seat .clk ~ .f4-km, .f4-seat .btn ~ .f4-km { margin-left: .2rem; }
  /* Bogey difficulty: three buttons in a row, blinking a few times when the first Bogey sits down */
  /* a small pink crosshair on the grid lines at the board's exact center (tano 12-26, trial) */
  .f4-mid { position: absolute; left: 50%; top: 50%; width: 15px; height: 15px; transform: translate(-50%, -50%); z-index: 3; pointer-events: none;
    background: linear-gradient(var(--pink), var(--pink)) center / 1px 100% no-repeat, linear-gradient(var(--pink), var(--pink)) center / 100% 1px no-repeat; }
  .light .f4-mid { --pink: var(--pink-dark); }
  .f4-bgl { position: absolute; pointer-events: none; z-index: 5; }
  .f4-cur, .f4-ghost { position: absolute; transition: left .45s cubic-bezier(.6,0,.2,1), top .45s cubic-bezier(.6,0,.2,1), opacity .3s; }
  .f4-ghost { width: calc(100% / 14); height: calc(100% / 14); transform: translate(-50%, -50%); }
  .f4-ghost svg { display: block; width: 100%; height: 100%; }
  .f4-cur { width: 21px; height: 17px; transform: translate(-7.2px, -8.5px); }   /* the middle of the triangle sits on the point */
  .f4-cur .bob { animation: f4-bob 1.7s ease-in-out infinite alternate; }
  .f4-cur.thrust .bob { animation-play-state: paused; }
  @keyframes f4-bob { from { transform: translate(0, 2px); } to { transform: translate(1px, -3px); } }
  .f4-cur .nose { position: relative; width: 21px; height: 17px; transform-origin: 7.2px 8.5px; transition: transform .22s ease-out; }
  .f4-cur .jet { position: absolute; right: 19px; top: 6px; width: 18px; height: 5px; opacity: 0; transform-origin: right; background: linear-gradient(to left, var(--pink), transparent); clip-path: polygon(0 50%, 100% 0, 100% 100%); }
  .f4-cur.thrust .jet { opacity: 1; animation: f4-jet .11s steps(2) infinite; }
  @keyframes f4-jet { to { transform: scaleX(.6); } }
  @media (prefers-reduced-motion: reduce) { .f4-cur .bob, .f4-cur .jet { animation: none; } }
  .f4-cur svg { display: block; width: 21px; height: 17px; color: var(--pink); }
  .f4-cur span { position: absolute; left: 1px; bottom: 19px; white-space: nowrap; font: 700 11px/1 ${o.mono}; letter-spacing: .04em; text-transform: uppercase; color: var(--pink); text-shadow: 0 0 3px var(--bg), 0 0 3px var(--bg), 0 0 2px var(--bg); }
  .light .f4-cur svg, .light .f4-cur span { color: var(--pink-dark); }
  /* event moves: one short move and one HUD word each (tano 12-26) */
  .f4-cur span.hud { animation: f4-hud .32s steps(1, end) 4; }
  @keyframes f4-hud { 50% { opacity: .15; } }
  .f4-cur.evade:not(.thrust) .bob { animation: none !important; }
  .f4-cur.evade svg { animation: f4-evade .7s steps(1, end) infinite !important; }
  /* a Bogey on the right or the far side faces left, its name flush right with the triangle's back edge (tano 12-26, Ace Combat radar) */
  .f4-cur.west span { left: auto; right: 7.6px; }
  @keyframes f4-evade { 50% { opacity: .15; } }
  .f4-cur.cover:not(.thrust) .bob { width: 21px; height: 17px; transform-origin: 7.2px 8.5px; animation: f4-orbit 3.8s linear infinite !important; }
  .f4-cur.cover:not(.thrust) span { transform-origin: 6.2px calc(100% + 10.5px); animation: f4-level 3.8s linear infinite; }
  @keyframes f4-orbit { from { transform: rotate(0deg) translateY(calc(var(--sq, 40px) * -.85)); } to { transform: rotate(360deg) translateY(calc(var(--sq, 40px) * -.85)); } }
  @keyframes f4-level { from { transform: rotate(0deg); } to { transform: rotate(-360deg); } }
  .f4-cur.bingo svg { animation: f4-bingo 2.8s steps(1, end) infinite; }
  @keyframes f4-bingo { 0%, 84%, 92% { opacity: 1; } 80%, 88%, 96% { opacity: .3; } }
  .f4-lock { position: absolute; width: calc(100% / 14); height: calc(100% / 14); transform: translate(-50%, -50%); color: var(--pink); }
  .light .f4-lock { color: var(--pink-dark); }
  .f4-lock::before { content: ""; position: absolute; inset: 0; animation: f4-lock .42s cubic-bezier(.2,.8,.2,1);
    background: linear-gradient(currentColor 0 0) 0 0 / 28% 2px, linear-gradient(currentColor 0 0) 0 0 / 2px 28%, linear-gradient(currentColor 0 0) 100% 0 / 28% 2px, linear-gradient(currentColor 0 0) 100% 0 / 2px 28%,
      linear-gradient(currentColor 0 0) 0 100% / 28% 2px, linear-gradient(currentColor 0 0) 0 100% / 2px 28%, linear-gradient(currentColor 0 0) 100% 100% / 28% 2px, linear-gradient(currentColor 0 0) 100% 100% / 2px 28%; background-repeat: no-repeat; }
  @keyframes f4-lock { from { transform: scale(2.4); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .f4-cur *, .f4-lock::before { animation: none !important; } }
  .f4-sq[data-fly] > svg { visibility: hidden; }
  .f4-seat .td { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--pink); display: none; }   /* takes no room unless it is showing, so the right padding matches the left (tano) */
  .f4-seat.up .td { display: block; }
  .f4-seat .sw.out { opacity: .3; }
  /* a player named in a sentence: their swatch, inline */
  .f4-chip { display: inline-block; width: .72em; height: .72em; margin: 0 .3em; vertical-align: -.02em; }
  .f4-seat .btn { padding: .45rem .7rem; font-size: ${o.small}; white-space: nowrap; flex: none; }
  .f4-invite { display: flex; gap: 6px; align-items: stretch; min-width: 0; }
  .f4-invite .lnk { all: unset; box-sizing: border-box; flex: 1 1 auto; min-width: 0; border: 1px solid var(--btn-line); padding: .6rem .7rem; cursor: text;
    user-select: text !important; -webkit-user-select: text !important;
    font: 400 ${o.small}/1.2 ${o.num}; color: var(--fg); }
  .f4-invite .btn { white-space: nowrap; flex: none; }
  .f4-err { color: var(--pink); min-height: 0; }
  .light .f4-err { color: var(--pink-dark); }
  .f4-err:empty { display: none; }
  /* stepping through a finished game */
  .f4-rv2 { display: flex; align-items: stretch; border: 1px solid var(--btn-line); height: 2.4rem; }
  .f4-rv2 .n { flex: 1; display: grid; place-items: center; font: 500 ${o.small}/1 ${o.num || o.mono}; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); }
  .f4-rv2 button { all: unset; box-sizing: border-box; width: 2.8rem; display: grid; place-items: center; cursor: var(--tano-cursor, pointer); color: var(--fg); }
  .f4-rv2 button:first-child { border-right: 1px solid var(--btn-line); } .f4-rv2 button:last-child { border-left: 1px solid var(--btn-line); }
  .f4-rv2 button svg { width: 11px; height: 11px; }
  /* the dot and the swatches stand on the numbers' baseline, raised to the middle of the digits (--numcap: digit height in em, measured) */
  .f4-rv2 .ln { display: inline-flex; align-items: baseline; }
  .f4-rv2 .n i { position: relative; bottom: calc((var(--numcap, .7) * 1em - 6px) / 2); width: 6px; height: 6px; border-radius: 50%; margin-left: .8em; background: var(--pink); animation: f4-live 1.8s ease-in-out infinite; }   /* looking back: the game is still on, tap to return (tano 12-28) */
  .light .f4-rv2 .n i { background: var(--pink-dark); }
  @keyframes f4-live { 50% { opacity: .15; } }
  @media (prefers-reduced-motion: reduce) { .f4-rv2 .n i { animation: none; } }
  .f4-rv2 button.n { display: flex; justify-content: center; align-items: center; width: auto; border: 0; }
  .f4-rv2 button.n:disabled { opacity: 1; }
  .f4-past .f4-cur { opacity: 0 !important; }   /* the Bogeys are in the present, not in the move being looked at */
  .f4-rv2 button:not(:disabled):hover { background: var(--field); color: var(--strong); }
  .f4-rv2 button:disabled { opacity: .3; cursor: default; }
  .f4-rv2 button:focus-visible { outline: 1px solid var(--strong); outline-offset: -3px; }
  .f4-mv .moves span.cur { text-decoration: underline; text-underline-offset: 3px; }
  .f4-panel .row-btns { display: flex; flex-wrap: wrap; gap: 6px; }
  .f4-panel .row-btns .btn { flex: none; }
  .f4-panel .row-btns .btn[data-act="leave"] { background: transparent; box-shadow: inset 0 0 0 1px var(--mute); color: var(--fg); }   /* leaving is the quiet choice: hairline, no fill (tano 12-26) */
  .f4-panel .row-btns .btn[hidden] { display: none; }
  .f4-panel .f4-caps { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem 1.4rem; }
  .f4-panel .f4-caps[hidden] { display: none; }
  .f4-caps .pts { display: inline-flex; align-items: baseline; gap: .5rem; font: 400 ${o.small}/1 ${o.num || o.mono}; color: var(--fg); font-variant-numeric: tabular-nums; }
  .f4-caps .sws { display: inline-flex; gap: 3px; position: relative; bottom: calc((var(--numcap, .7) * 1em - .72em) / 2); }
  .f4-caps .f4-chip { margin: 0; vertical-align: 0; }
  .f4-mv .moves { grid-template-columns: 2em repeat(4, minmax(0, 6.2em)); max-width: 30rem; }
  .f4-mv .moves span { overflow: hidden; white-space: nowrap; }
  .f4-seat .btn + .st, .f4-seat .st + .btn { margin-left: .2rem; }
  /* who joined / left / is ready, newest on top */
  .f4-feed { display: grid; gap: .2rem; font-size: ${o.small}; color: var(--mute); margin-top: -.4rem; }
  .f4-feed:empty { display: none; }
  .f4-feed span:nth-child(2) { opacity: .7; } .f4-feed span:nth-child(3) { opacity: .45; }
  /* game over: the winners' kings glitch pink (same flicker as beating Tano), the losers' board goes grey */
  .f4-sq.f4lose svg { animation: f4-blink ${LOSE_BLINK_MS}ms steps(1, end) ${LOSE_BLINKS}; }
  @keyframes f4-blink { 0%, 49.99% { opacity: .12; } 50%, 100% { opacity: 1; } }
  .f4-sq svg.f4-fade { animation: f4-dissolve ${FADE_MS}ms ease-in-out both; }
  @keyframes f4-dissolve { to { opacity: 0; } }
  .f4-sq.f4win::after { content: ""; position: absolute; inset: 0; z-index: 1; pointer-events: none; animation: win-glitch ${o.winMs}ms steps(1, end) ${o.winTimes}; }
  .f4-panel .status .main.f4-big { font-size: 1.6em; }
  /* vote to kick (online): a card over the board for all four players (tano's mockup, 2026-12-18) */
  .f4-kick { position: absolute; inset: 0; z-index: 6; display: grid; place-items: center; background: color-mix(in srgb, var(--bg) 70%, transparent); }
  .f4-kick[hidden] { display: none; }
  .f4-kc { width: min(86%, 300px); background: var(--bg); border: 1px solid var(--btn-line); display: grid; }
  .f4-kc .row { display: flex; align-items: center; gap: .55rem; padding: 0 .8rem; }
  .f4-kc .row + .row { border-top: 1px solid var(--btn-line); }
  .f4-kc .t { line-height: 1; text-box: trim-both cap alphabetic; }   /* text box = cap height, so it centers exactly on the swatch */
  .f4-kc .lab { height: 2.1rem; }
  .f4-kc .lab .t { font: 400 .8rem/1 ${o.num}; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); }
  .f4-kc .lab.hit .t { color: var(--pink); }
  .light .f4-kc .lab.hit .t { color: var(--pink-dark); }
  .f4-kc .name { height: 3.2rem; }
  .f4-kc .name .t { font-weight: 500; font-size: 1.25rem; text-transform: uppercase; color: var(--strong); }
  .f4-kc .sq { width: .95rem; height: .95rem; flex: none; display: block; }
  .f4-kc .tally { margin-left: auto; display: flex; gap: 3px; }
  .f4-kc .tally i { display: block; width: 20px; height: 6px; background: var(--field); box-shadow: inset 0 0 0 1px var(--btn-line); }
  .f4-kc .tally i.on { background: var(--pink); box-shadow: none; }
  .f4-kc .tally.off i.on { background: var(--mute); }   /* vote failed: the yes votes it got, in grey (tano) */
  .f4-kc .btns { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: .8rem; }
  .f4-kc .btns button { all: unset; box-sizing: border-box; display: grid; place-items: center; height: 2.5rem; cursor: pointer; box-shadow: inset 0 0 0 1px var(--btn-line); color: var(--strong); position: relative; overflow: hidden; }
  .f4-kc .btns button .t { position: relative; z-index: 1; font-weight: 500; font-size: 1rem; }
  .f4-kc .btns button::after { content: ""; position: absolute; inset: 0; pointer-events: none; }
  .f4-kc .btns button:not(:disabled):hover::after { animation: glitch .45s steps(1, end) forwards; }
  .light .f4-kc .btns button:not(:disabled):hover::after { animation-name: glitch-light; }
  .f4-kc .btns button:disabled { cursor: default; opacity: .3; }
  .f4-kc .btns button.on { opacity: 1; }
  .f4-kc .btns .wide { grid-column: 1 / -1; }
  .f4-kc .btns .fill { background: ${o.btnBg}; color: ${o.btnFg}; box-shadow: none; }
  .f4-kc .row.open, .f4-kc .row.open + .row { border-top: 0; }   /* game over: no lines around the rematch count (tano 12-28) */
  .f4-kc .x { all: unset; position: relative; margin-left: auto; width: 10px; height: 10px; color: var(--mute); cursor: var(--tano-cursor, pointer); }
  .f4-kc .x::before { content: ""; position: absolute; inset: -11px; }
  .f4-kc .x svg { display: block; width: 100%; height: 100%; }
  .f4-kc .x:hover, .f4-kc .x:focus-visible { color: var(--strong); }
  .f4-kc .btns.three { grid-template-columns: repeat(3, 1fr); }
  .f4-kc .btns.three button[aria-pressed="true"] { background: var(--field); }
  .f4-kc .name .sq + .sq { margin-left: -.2rem; }
  .f4-kc .name.win .t { color: var(--pink); }
  .light .f4-kc .name.win .t { color: var(--pink-dark); }
  .f4-kc .sub { height: 2.1rem; }
  .f4-kc .sub .t { font: 400 .8rem/1 ${o.num}; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); }
  .f4-kc .tally.four i { width: 16px; }
  .f4-kc .tally i.gone { background: var(--mute); box-shadow: none; opacity: .5; }
  .f4-kc .bar { height: 3px; background: var(--field); position: relative; overflow: hidden; }
  .f4-kc .bar i { position: absolute; inset: 0; background: var(--pink); transform-origin: left; animation: f4-drain var(--dur) linear var(--delay) both; }
  @keyframes f4-drain { from { transform: scaleX(1); } to { transform: scaleX(0); } }
  /* seat row: ... opens "Vote to kick" */
  .f4-seat { position: relative; }
  /* a row's ⋯ (tano 12-26): the actions open inside the row itself, as buttons under the name. Tap anywhere else to close */
  .f4-seat { flex-wrap: wrap; }
  .f4-seat .who { flex: 1 1 0; min-width: 0; display: flex; align-items: center; }
  .f4-seat .who .nm { flex: 0 1 auto; }
  .f4-seat .f4-crown { flex: none; }   /* outside the name, so a long one is cut and the crown isn't */
  /* shape says who, color says which side (tano 12-26): square = a person, triangle = a Bogey */
  .f4-seat > .sw.tri, .f4-kmenu button.w .sw.tri { width: 14px; height: 16px; margin: -2px -1px -2px 0; overflow: visible; }
  /* Friendly: the same triangle as an outline, no fill (tano 12-26) */
  .sw.tri polygon { fill: currentColor; }
  .sw.tri.ally polygon, .f4-cur.ally .nose polygon { fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: miter; }
  .f4-km { all: unset; box-sizing: border-box; flex: none; display: grid; place-items: center; width: 22px; height: 22px; margin: -3px -4px -3px 0; cursor: pointer; color: var(--mute); }
  .f4-km svg { width: 14px; height: 4px; }
  .f4-km:hover, .f4-km[aria-expanded="true"] { color: var(--strong); }
  .f4-km:focus-visible { outline: 2px solid var(--pink); }
  /* the ⋯ dropdown (tano 12-26): hangs from its own button, right edges lined up */
  .f4-kmenu { position: absolute; right: .55rem; top: calc(100% - .35rem); z-index: 8; min-width: 12.5rem; display: flex; flex-direction: column; background: var(--bg); border: 1px solid var(--btn-line); box-shadow: 0 8px 22px rgba(0, 0, 0, .35); animation: f4-menu .14s cubic-bezier(.2,.8,.2,1) both; }
  @keyframes f4-menu { from { opacity: 0; transform: translateY(-3px); } to { opacity: 1; transform: none; } }
  @media (prefers-reduced-motion: reduce) { .f4-kmenu { animation: none; } }
  .f4-kmenu button { all: unset; box-sizing: border-box; padding: .65rem .8rem; cursor: pointer; white-space: nowrap; font-size: ${o.small}; color: var(--fg); }
  .f4-kmenu button + button { border-top: 1px solid var(--line); }
  .f4-kmenu button:hover { background: var(--field); }
  .f4-kmenu .h { font: 500 ${o.small}/1 ${o.mono}; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); padding: .65rem .8rem .5rem; }
  .f4-kmenu button.w { display: flex; align-items: center; gap: .7rem; }
  .f4-kmenu button.w .sw { width: 12px; height: 12px; flex: none; }
  .f4-kmenu button.w .bg { color: var(--pink); }
  .light .f4-kmenu button.w .bg { color: var(--pink-dark); }
  .f4-kmenu button:focus-visible { outline: 2px solid var(--pink); }
  /* whose move (tano, 2026-12-18): a hazard stripe band in the mover's color, local + online. Both plates share one height and
     the same inset, centered on the band. Your own move online: the band turns pink and pulses. Under it, the turn order as 4 segments */
  .f4-band { display: grid; gap: 4px; }
  .f4-band .hz { --hc: #888; position: relative; height: 58px; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 12px; overflow: hidden; background: var(--hc); }
  .f4-band .hz::before { content: ""; position: absolute; inset: 0; background: repeating-linear-gradient(135deg, rgba(0,0,0,.24) 0 7px, transparent 7px 16px) 0 0 / 22.63px 22.63px; animation: f4-hz 1.2s linear infinite; }
  @keyframes f4-hz { to { background-position: 22.63px 0; } }
  .f4-band .hz > span { position: relative; height: 30px; display: flex; align-items: center; padding: 0 10px; background: var(--hc); color: #111; white-space: nowrap; min-width: 0; }
  .f4-band .nm { font-weight: 700; font-size: 1.15rem; letter-spacing: .02em; text-transform: uppercase; line-height: 1; overflow: hidden; }
  .f4-band .hz.paused::before { animation-play-state: paused; }   /* paused clock: the stripes stop too */
  .f4-band .lb { flex: none; font: 500 ${o.small}/1 ${o.mono}; letter-spacing: .06em; text-transform: uppercase; }
  .f4-band .hz.mine::after { content: ""; position: absolute; inset: 0; box-shadow: inset 0 0 0 2px #111; animation: f4-turn 1.3s ease-in-out infinite; pointer-events: none; }
  .f4-band .segs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
  /* under the band: four thin strokes, one per player in their color (tano). The edge beam (pink scan) runs on the mover's
     stroke only and slides to the next stroke each move */
  .f4-band .segs { position: relative; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; height: 3px; }
  .f4-band .segs i { display: block; height: 3px; background: var(--sc, #888); }
  .f4-band .segs i.out { background: color-mix(in srgb, var(--mute) 40%, var(--bg)); }   /* out: dark grey, like their pieces */
  .f4-band .segs b { position: absolute; top: 0; height: 3px; width: calc(25% - 3px); left: calc(var(--at, 0) * (25% + 1px)); transition: left .35s cubic-bezier(.7,0,.2,1);
    background: linear-gradient(90deg, transparent, var(--pink), transparent) 0 0 / 35% 100% no-repeat; animation: f4-scan 1.6s linear infinite; pointer-events: none; }
  @keyframes f4-scan { from { background-position: -40% 0; } to { background-position: 140% 0; } }
  @media (prefers-reduced-motion: reduce) { .f4-band .segs b { animation: none; transition: none; background: var(--pink); opacity: .6; } }
  .f4-panel.f4-banded .f4-seat .td { display: none; }   /* the band says whose move it is: no dot in the seat rows */
  /* online only: heading ring in the board's empty top-right corner (top-left has - / +). One thin circle, nothing inside,
     a triangle in the mover's color on the ring, facing their side of the board. It glides round with a light trail, then locks in */
  .f4-cmp { position: absolute; right: 0; top: 0; width: calc(300% / 14); height: calc(300% / 14); display: grid; place-items: center; z-index: 3; pointer-events: none; }
  .f4-cmp[hidden] { display: none; }
  .f4-cmp svg { width: 86%; height: 86%; overflow: visible; display: block; }   /* ring = 79% of the 3x3 corner; bigger than 72% so the text has room inside it (tano 12-26) */
  /* compass v2 (tano picked option A, 2026-12-19): the ring is also the clock. A band in the mover's color, centered on the
     marker, shrinks as their time runs out; their time in the middle, one small line under it. No pink on the ring or
     marker, ever: on your move they're your own color. Pink is only for text (YOUR MOVE, CHECK, under 30s) */
  .f4-cmp .tm { fill: none; stroke: var(--ac); stroke-width: 3; }
  .f4-cmp .ct { fill: var(--strong); font-weight: 500; font-size: 22px; font-variant-numeric: tabular-nums; }
  .f4-cmp .cl { fill: var(--mute); font: 6.6px/1 ${o.mono}; letter-spacing: .6px; text-transform: uppercase; }
  .f4-cmp.mine .cl, .f4-cmp .cl.hot, .f4-cmp .ct.low { fill: var(--pink); }
  .light .f4-cmp.mine .cl, .light .f4-cmp .cl.hot, .light .f4-cmp .ct.low { fill: var(--pink-dark); }
  .f4-cmp .ct.off { fill: var(--mute); }
  .f4-cmp .ct.inf { font-size: 42px; }
  .f4-cmp .cl.hot { animation: f4-turn 0.9s steps(2, jump-none) infinite; }
  .f4-cmp:has(.ct.low) :is(.ring, .tm) { animation: f4-turn 1.3s ease-in-out infinite; }   /* pulse only in the last 30s (tano 12-26) */
  /* local (tano, 2026-12-19): only with a clock. No marker, no turning: the board already turns to the player up, so the
     ring is just their color + time. It drains clockwise from 12 like a timer and fades over to the next player each turn */
  .f4-cmp.loc .gh, .f4-cmp.loc .mg, .f4-cmp.loc .trail { display: none; }
  .f4-cmp.swap svg { animation: f4-cswap .32s ease-out; }
  @keyframes f4-cswap { from { opacity: 0; } to { opacity: 1; } }
  .f4-cmp .ring { fill: none; stroke: var(--mute); stroke-width: 1.25; opacity: .8; }
  .f4-cmp .trail { fill: none; stroke: var(--ac); stroke-width: 3; opacity: 0; transition: opacity .45s ease; }
  .f4-cmp .trail.on { opacity: .9; transition: none; }
  .f4-cmp .mk { fill: var(--ac); }
  .f4-cmp .gh { opacity: 0; }
  .f4-cmp.moving .gh { opacity: .35; } .f4-cmp.moving .gh + .gh { opacity: .15; }
  .f4-cmp .lock { animation: f4-lock .34s steps(1); }
  @keyframes f4-lock { 0% { opacity: .15; } 25% { opacity: 1; } 45% { opacity: .25; } 65% { opacity: 1; } 80% { opacity: .5; } 100% { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .f4-band .hz::before, .f4-band .hz.mine::after, .f4-cmp:has(.ct.low) :is(.ring, .tm), .f4-cmp .cl.hot, .f4-cmp.swap svg { animation: none; } }
  @media (prefers-reduced-motion: reduce) { .f4-sq.f4lose svg { animation: none; } .f4-sq.f4win::after { animation: none; background: color-mix(in srgb, var(--pink) 45%, transparent); } }
`;

// move each clock option's text so the middle of its capitals sits on the row's middle, level with the bracket and the circle.
// Measured, because fonts (Monument Grotesk) don't sit in the middle of their own line box
const capCv = document.createElement("canvas").getContext("2d");
function centreCaps(rows) {
  rows.forEach((row) => {
    const t = row.querySelector(".nm"); if (!t || !t.offsetHeight) return;
    t.style.position = "relative"; t.style.top = "0px";
    let line = t.firstElementChild;   // .nm is a flex row, so the baseline probe needs a plain inline box to sit in
    if (!line) { line = document.createElement("span"); line.textContent = t.textContent; t.textContent = ""; t.appendChild(line); }
    const probe = document.createElement("i"); probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
    line.appendChild(probe);
    const base = probe.getBoundingClientRect().top; probe.remove();
    const cs = getComputedStyle(t); capCv.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const r = row.getBoundingClientRect(), off = r.top + r.height / 2 - (base - capCv.measureText("H").actualBoundingBoxAscent / 2);
    t.style.top = off.toFixed(1) + "px";
  });
}
const INFO_DOT = `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="7.25" y="7" width="1.5" height="5" fill="currentColor"/><rect x="7.25" y="4" width="1.5" height="1.6" fill="currentColor"/></svg>`;   // an "i" in the same hairline square as the other board buttons
const INFO_ICON = `<svg viewBox="0 0 13 13" aria-hidden="true"><circle cx="6.5" cy="6.5" r="5.8" stroke="currentColor" stroke-width="1.2" fill="none"/><rect x="5.9" y="5.8" width="1.2" height="4.2" fill="currentColor"/><rect x="5.9" y="3.4" width="1.2" height="1.3" fill="currentColor"/></svg>`;

export function mount(o) {
  const { root, wrap } = o;
  const style = document.createElement("style");
  style.textContent = css(o);
  root.appendChild(style);

  // ── DOM ──
  const box = document.createElement("div");
  box.className = "f4-box";
  box.innerHTML = `<div class="f4-board" role="group" aria-label="4 player chess board"></div>`;
  // board cells are made once; each draw only touches the squares that changed (speed)
  const bgEl = document.createElement("div"); bgEl.className = "f4-bg"; bgEl.innerHTML = "<i></i>";
  o.boardCol.prepend(box);
  const zoomEl = document.createElement("div");
  zoomEl.className = "f4-zoom";
  zoomEl.innerHTML = `<button type="button" data-z="1" aria-label="Bigger board"><svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="5" width="8" height="2" fill="currentColor"/><rect x="5" y="2" width="2" height="8" fill="currentColor"/></svg></button><button type="button" data-z="-1" aria-label="Smaller board"><svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="5" width="8" height="2" fill="currentColor"/></svg></button>`;
  box.appendChild(zoomEl);
  const thmEl = document.createElement("div");
  thmEl.className = "f4-thm";
  thmEl.innerHTML = `<div class="in"><span class="w" aria-live="polite"></span><span class="b"><button type="button" data-th="-1" aria-label="Previous color theme"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M6.5 1.5L3 5l3.5 3.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="square"/></svg></button><button type="button" data-th="1" aria-label="Next color theme"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3.5 1.5L7 5 3.5 8.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="square"/></svg></button></span></div>`;
  box.appendChild(thmEl);
  const thmW = thmEl.querySelector(".w");
  const cmpEl = document.createElement("div");
  cmpEl.className = "f4-cmp"; cmpEl.hidden = true; cmpEl.setAttribute("aria-hidden", "true");
  const MARK = '<path class="mk" d="M50 7.5 L56.5 18.5 L43.5 18.5 Z"/>';   // small and tight to the ring, so it clears the time on every side
  cmpEl.innerHTML = `<svg viewBox="0 0 100 100"><circle class="ring" cx="50" cy="50" r="46"/><path class="tm"/><path class="trail"/><g class="gh">${MARK}</g><g class="gh">${MARK}</g><g class="mg">${MARK}</g>`
    + `<text class="ct" x="50" y="58" text-anchor="middle"></text><text class="cl" x="50" y="66.5" text-anchor="middle"></text></svg>`;
  const cmpTm = cmpEl.querySelector(".tm"), cmpCt = cmpEl.querySelector(".ct"), cmpCl = cmpEl.querySelector(".cl");
  // the site font has proportional digits (tabular-nums does nothing), so a centered "9:59" -> "10:04" or a 1 -> 4 nudged the
  // whole time sideways after a move (tano). Each character gets its own fixed slot, centered in it: the time never shifts
  const CT_DIGIT = 12, CT_COLON = 5.8;
  let ctLast = "";
  const setCt = (txt) => {
    if (txt === ctLast) return;
    ctLast = txt;
    const w = [...txt].map((ch) => (ch === ":" ? CT_COLON : CT_DIGIT));
    let x = 50 - w.reduce((a2, b2) => a2 + b2, 0) / 2;
    cmpCt.innerHTML = [...txt].map((ch, i) => { const cx = x + w[i] / 2; x += w[i]; return `<tspan x="${cx.toFixed(2)}">${ch}</tspan>`; }).join("");
  };
  box.appendChild(cmpEl);
  const kickEl = document.createElement("div");
  kickEl.className = "f4-kick"; kickEl.hidden = true;
  kickEl.innerHTML = `<div class="f4-kc" role="dialog" aria-live="polite"></div>`;
  box.appendChild(kickEl);
  // the difficulty card: comes up over the board when the host adds a Bogey, and from its ⋯ menu; a pick closes it (tano 12-26)
  const pickEl = document.createElement("div");
  pickEl.className = "f4-kick"; pickEl.hidden = true;
  box.appendChild(pickEl);
  pickEl.addEventListener("click", (e) => {   // a level picks and closes; a tap beside the card keeps the level it has
    const lv = e.target.closest("[data-level]"), at = levelPick;
    if (!lv && e.target !== pickEl) return;
    levelPick = null;
    if (lv && at && host) send("level", { seat: at, level: lv.dataset.level });
    draw();
  });
  const kcEl = kickEl.firstElementChild;
  // rules: a permanent (i) in the board's empty bottom-left corner; its card opens over the board (tano)
  const infoEl = document.createElement("button");
  infoEl.type = "button"; infoEl.className = "f4-info"; infoEl.title = "Rules";
  infoEl.setAttribute("aria-label", "Rules"); infoEl.setAttribute("aria-controls", "f4-rules"); infoEl.setAttribute("aria-expanded", "false");
  infoEl.innerHTML = INFO_DOT;
  box.appendChild(infoEl);
  const rulesEl = document.createElement("div");
  rulesEl.className = "f4-rules"; rulesEl.id = "f4-rules"; rulesEl.hidden = true;
  // paragraphs, and only what isn't obvious from normal chess (tano 12-21)
  rulesEl.innerHTML = `<div class="card">
      <button type="button" class="x" aria-label="Close rules"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1l8 8M9 1L1 9" fill="none" stroke="currentColor" stroke-width="1.3"/></svg></button>
      <div><h4>Every game</h4><p>Turns pass clockwise. There is no en passant.</p><p>Pawns become queens on the 8th row from your side in Free for all, and on the 11th in Teams.</p></div>
      <div data-rm="teams"><h4>Teams</h4><p>Partners sit across from each other. Each team has two kings: checkmate either enemy king to win.</p><p>Resign or run out of time and only you're out. Your grey pieces can be taken, and your partner plays on.</p></div>
      <div data-rm="ffa"><h4>Free for all</h4><p>Every player for themselves. Get mated or stalemated, resign or run out of time and you're out. Your grey pieces can be taken.</p><p>Last player standing wins. A stalemate between the last two is a draw.</p></div>
    </div>`;
  box.appendChild(rulesEl);
  const toggleRules = () => { rulesOpen = !rulesOpen; draw(); };
  infoEl.addEventListener("click", toggleRules);
  rulesEl.addEventListener("click", toggleRules);   // a tap anywhere on it closes it
  const bgl = document.createElement("div");   // Bogey cursors, laid over the board (which turns; this doesn't)
  bgl.className = "f4-bgl"; bgl.setAttribute("aria-hidden", "true");
  box.appendChild(bgl);
  const curs = {};
  const boardEl = box.firstElementChild;
  const midEl = document.createElement("div"); midEl.className = "f4-mid"; midEl.setAttribute("aria-hidden", "true");
  box.insertBefore(midEl, bgl);
  boardEl.appendChild(bgEl);
  const cells = [];   // [r*14+c] -> { el, cls, pc }
  for (let r = 0; r < 14; r++) for (let c = 0; c < 14; c++) {
    const el = document.createElement("div");
    if (R.onBoard(r, c)) { el.dataset.r = r; el.dataset.c = c; el.dataset.sq = R.sqName([r, c]); }   // data-sq: the site cursor shows it (D1, N14...)
    boardEl.appendChild(el);
    cells.push({ el, cls: "", pc: "" });
  }
  // full table and you haven't tapped Ready: "Ready up" blinks beside the cursor anywhere on the page, in place of the square
  // names (tano 12-26). It goes on <body> so it isn't boxed into the board; it stops with the lobby, or when chess isn't on screen
  let nudgeT = null, nudgeOn = false, mouse = null, tag = null, mute = null, mid = null;
  const showing = () => box.isConnected && box.getClientRects().length > 0 && !document.querySelector("tano-vector");   // Vector Intercept covers the page
  const placeTag = () => {
    if (!tag) return;
    const up = !!mouse && showing();
    tag.style.display = up ? "block" : "none";
    tag.style.visibility = nudgeOn ? "visible" : "hidden";
    mute.disabled = !up;   // the site cursor's own label (square names) is off only while ours is up
    if (!up) return;
    const w = tag.offsetWidth, x = mouse[0] + 18 + w > innerWidth ? mouse[0] - 18 - w : mouse[0] + 18;
    if (mid === null) {   // Monument doesn't sit mid-line, so centre the capitals themselves on the pointer
      const probe = document.createElement("i"); probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
      tag.appendChild(probe);
      const base = probe.getBoundingClientRect().top - tag.getBoundingClientRect().top; probe.remove();
      const cs = getComputedStyle(tag), c = document.createElement("canvas").getContext("2d");
      c.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      mid = base - c.measureText("H").actualBoundingBoxAscent / 2;
    }
    tag.style.transform = `translate(${x}px, ${(mouse[1] - mid).toFixed(1)}px)`;
  };
  function nudge(on) {
    if (on === !!nudgeT) return;
    clearInterval(nudgeT); nudgeT = null; nudgeOn = false;
    if (!on) { if (tag) { tag.remove(); mute.remove(); tag = mute = null; } return; }
    tag = document.createElement("div"); tag.textContent = "\u25b8 Ready up";   // styled like the site cursor's "\u25b8 VIEW" (tano 12-26)
    mid = null; tag.setAttribute("aria-hidden", "true"); tag.setAttribute("data-f4-nudge", "");
    tag.style.cssText = `position:fixed;left:0;top:0;z-index:2147483646;pointer-events:none;white-space:nowrap;text-transform:uppercase;line-height:1;font-size:1.1rem;font-family:"Monument Grotesk","Monument Grotesk Variable","ABC Monument Grotesk","Helvetica Neue",Helvetica,Arial,sans-serif;color:${getComputedStyle(pickEl).getPropertyValue("--pink").trim() || "#e58ff5"}`;
    mute = document.createElement("style"); mute.textContent = "#xh3 .xh-label { display: none !important; }";
    document.head.appendChild(mute); document.body.appendChild(tag);
    nudgeT = setInterval(() => { nudgeOn = !nudgeOn; placeTag(); }, 500);
    nudgeOn = true; placeTag();
  }
  const onMove = (e) => { mouse = [e.clientX, e.clientY]; placeTag(); };
  const onOut = (e) => { if (!e.relatedTarget) { mouse = null; placeTag(); } };   // the mouse left the window
  document.addEventListener("mousemove", onMove, { passive: true });
  document.addEventListener("mouseout", onOut, { passive: true });
  window.addEventListener("tano-vector", placeTag);   // it opened or closed
  const svgCache = new Map();

  // ── board size: as big as the column allows, but never taller than the window, so the whole board is always in view.
  // - / + scale it down from there (saved per browser)
  let rulesOpen = false;   // the rules card behind the (i)
  let openW = null;   // which row (online / local) has its Teams / Free for all open; all closed at first (tano)
  const ZOOMS = [0.5, 0.6, 0.7, 0.8, 0.9, 1];
  let zi = ZOOMS.length - 1;
  try { const z = +localStorage.getItem("tanomate-4p-zoom"); if (ZOOMS.includes(z)) zi = ZOOMS.indexOf(z); } catch (e) {}
  function fit() {
    if (!box.isConnected) return;
    const phone = matchMedia(`(max-width: ${o.phoneMax}px)`).matches;
    const pad = phone ? parseFloat(getComputedStyle(wrap).paddingLeft) || 0 : 0;
    // two columns: the board column is exactly the board's width, so the panel sits right next to it (flush left, like the other modes)
    const layout = o.boardCol.parentElement, cs = getComputedStyle(layout);
    const grid = !phone && cs.display === "grid";
    // the layout ends where the site's top nav ends (ABOUT); the panel is centered in the space right of the board (tano)
    const nav = document.querySelector(".tn-nav");
    layout.style.marginRight = "";
    if (grid && nav) {
      const over = Math.round(layout.getBoundingClientRect().right - nav.getBoundingClientRect().right);
      if (over > 0 && over < 200) layout.style.marginRight = over + "px";
    }
    const PANEL_MIN = 300, GAP = 24;   // panel never narrower than 300, at least 24px clear of the board and of ABOUT
    const colW = grid ? layout.clientWidth - PANEL_MIN - 2 * GAP : o.boardCol.clientWidth, avail = colW + 2 * pad;
    // height: the whole board in view on load, counting the page space above it (header, nav)
    const top = box.getBoundingClientRect().top + window.scrollY;
    const room = top < window.innerHeight * 0.4 ? window.innerHeight - top - (phone ? 8 : 16) : window.innerHeight - (phone ? 12 : 32);
    const base = Math.min(avail, room, 1000);
    const size = Math.max(160, Math.floor(base * ZOOMS[zi]));
    box.style.width = size + "px"; box.style.maxWidth = "none";
    layout.style.gridTemplateColumns = grid ? `${size}px minmax(${PANEL_MIN + 2 * GAP}px, 1fr)` : "";
    layout.style.columnGap = grid ? "0" : "";
    o.panel.style.justifySelf = grid ? "center" : ""; o.panel.style.width = grid ? `min(340px, calc(100% - ${2 * GAP}px))` : "";
    box.style.marginLeft = box.style.marginRight = "";
    if (phone) box.style.marginLeft = Math.round((avail - size) / 2 - pad) + "px";   // phones: centered, edge to edge at full size
    zoomEl.querySelector('[data-z="-1"]').disabled = zi === 0;
    zoomEl.querySelector('[data-z="1"]').disabled = zi === ZOOMS.length - 1;
  }
  thmEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-th]"); if (!b || !canTheme()) return;
    const n = THEME_KEYS.length, k = THEME_KEYS[(THEME_KEYS.indexOf(themeKey()) + +b.dataset.th + n) % n];
    themePref = k; try { localStorage.setItem(THEME_KEY, k); } catch (e2) {}   // picked before a table (online) or before the first move (local); a lobby is locked to its theme (tano 12-19)
    // the new colors flick on with a short glitch
    boardEl.classList.remove("f4-tpk"); void boardEl.offsetWidth; boardEl.classList.add("f4-tpk");
    clearTimeout(tpkT); tpkT = setTimeout(() => boardEl.classList.remove("f4-tpk"), 400);
    draw();
  });
  zoomEl.addEventListener("click", (e) => {
    const b = e.target.closest("[data-z]"); if (!b || b.disabled) return;
    zi = Math.max(0, Math.min(ZOOMS.length - 1, zi + +b.dataset.z));
    try { localStorage.setItem("tanomate-4p-zoom", String(ZOOMS[zi])); } catch (e2) {}
    fit();
  });
  const fitObs = new ResizeObserver(() => fit());
  fitObs.observe(o.boardCol.parentElement);
  window.addEventListener("resize", fit);
  requestAnimationFrame(fit);
  setTimeout(fit, 700);   // the site's header can settle after we mount (fonts, images): measure again
  if (document.readyState !== "complete") window.addEventListener("load", fit, { once: true });

  const panel = document.createElement("div");
  panel.className = "f4-panel";
  panel.innerHTML = `
    <div class="f4-setup">
      <div class="mode-list f4-slist">
        <button type="button" class="mode-opt f4-wopt" data-w="online" aria-expanded="false"><span class="nm">Online<span class="f4-rv"><span class="v"></span><svg class="f4-chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 3.25L5 6.75L8.5 3.25" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="square"/></svg></span></span><span class="ds">Invite 3 friends with a link.</span></button>
        <div class="f4-sub" data-for="online"><button type="button" class="mode-opt f4-ropt" data-r="teams"><span class="nm">Teams</span><span class="ds">Two against two.</span><span class="ck" aria-hidden="true"><svg viewBox="0 0 10 10"><path d="M1.8 5.2L4 7.3L8.3 2.8" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="square"/></svg></span></button><button type="button" class="mode-opt f4-ropt" data-r="ffa"><span class="nm">Free for all</span><span class="ds">Every player for themselves.</span><span class="ck" aria-hidden="true"><svg viewBox="0 0 10 10"><path d="M1.8 5.2L4 7.3L8.3 2.8" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="square"/></svg></span></button></div>
        <button type="button" class="mode-opt f4-wopt" data-w="local" aria-expanded="false"><span class="nm">Local<span class="f4-rv"><span class="v"></span><svg class="f4-chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 3.25L5 6.75L8.5 3.25" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="square"/></svg></span></span><span class="ds">Pass and play on this screen.</span></button>
        <div class="f4-sub" data-for="local"><button type="button" class="mode-opt f4-ropt" data-r="teams"><span class="nm">Teams</span><span class="ds">Two against two.</span><span class="ck" aria-hidden="true"><svg viewBox="0 0 10 10"><path d="M1.8 5.2L4 7.3L8.3 2.8" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="square"/></svg></span></button><button type="button" class="mode-opt f4-ropt" data-r="ffa"><span class="nm">Free for all</span><span class="ds">Every player for themselves.</span><span class="ck" aria-hidden="true"><svg viewBox="0 0 10 10"><path d="M1.8 5.2L4 7.3L8.3 2.8" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="square"/></svg></span></button></div>
      </div>
    </div>
    <div class="f4-band" hidden><div class="hz"><span class="nm"></span><span class="lb"></span></div><div class="segs">${R.SEATS.map((k) => `<i data-s="${k}"></i>`).join("")}<b></b></div><div class="tms" hidden>${R.SEATS.map((k) => `<span class="clk" data-clk="${k}"></span>`).join("")}</div></div>
    <div class="status" aria-live="polite"><div class="main"></div><div class="sub"></div></div>
    <div class="f4-err"></div>
    <div class="f4-invite" hidden><input class="lnk" type="text" readonly spellcheck="false" aria-label="Invite link"><button class="btn" type="button" data-act="copy"><span class="t">Copy invite</span></button></div>
    <div class="f4-clock" hidden><div class="mode-list f4-slist"><button type="button" class="mode-opt f4-wopt f4-cw" aria-expanded="false"><span class="nm">Clock<span class="f4-rv"><span class="v"></span><svg class="f4-chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 3.25L5 6.75L8.5 3.25" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="square"/></svg></span></span></button><div class="f4-sub f4-csub" hidden>${["5+3", "10+5", "15+10", "off"].map((k) => `<button type="button" class="mode-opt f4-ropt f4-copt" data-tc="${k}"><span class="nm">${CLOCK_NAME(k)}</span><span class="ck" aria-hidden="true"><svg viewBox="0 0 10 10"><path d="M1.8 5.2L4 7.3L8.3 2.8" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="square"/></svg></span></button>`).join("")}</div></div></div>
    <div class="f4-tbl"><div class="f4-seats"></div></div>
    <div class="f4-feed" aria-live="polite"></div>
    <div class="f4-rv2" hidden><button type="button" data-step="-1" aria-label="Previous move"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M6.5 1.5L3 5l3.5 3.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="square"/></svg></button><button type="button" class="n" data-step="end"></button><button type="button" data-step="1" aria-label="Next move"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M3.5 1.5L7 5l-3.5 3.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="square"/></svg></button></div>
    <div class="row-btns">
      <button class="btn primary" type="button" data-act="create"><span class="t">Create game</span></button>
      <button class="btn" type="button" data-act="rejoin"><span class="t">Rejoin last game</span></button>
      <button class="btn primary" type="button" data-act="new"><span class="t">New game</span></button>
      <button class="btn" type="button" data-act="undo"><span class="t">Undo</span></button>
      <button class="btn primary" type="button" data-act="ready"><span class="t">Ready</span></button>
      <button class="btn primary" type="button" data-act="rematch"><span class="t">Rematch</span></button>
      <button class="btn" type="button" data-act="results" hidden><span class="t">Results</span></button>
      <button class="btn ic" type="button" data-act="pause" aria-label="Pause clock" title="Pause"><span class="t">${PAUSE_ICON}</span></button>
      <button class="btn" type="button" data-act="resign"><span class="t">Resign</span></button>
      <button class="btn" type="button" data-act="end" hidden><span class="t">End game</span></button>
      <button class="btn" type="button" data-act="leave"><span class="t">Leave table</span></button>
    </div>
    <div class="caps f4-caps" aria-label="Points taken"></div>`;
  const mv = document.createElement("div");
  mv.className = "move-list f4-mv";
  mv.innerHTML = `<div class="mv-head"><div class="label">Moves</div><button class="mv-tog" type="button" aria-expanded="false" aria-label="Show moves"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.75L3.5 3.75L6 6.25L8.5 3.75L9.5 4.75L6 8.25Z" fill="currentColor"/></svg></button></div><div class="moves"></div>`;
  o.panel.append(panel, mv);
  const q = (s) => panel.querySelector(s);
  const mainEl = q(".status .main"), subEl = q(".status .sub"), errEl = q(".f4-err"), seatsEl = q(".f4-seats"), clockEl = q(".f4-clock"), capsEl = q(".f4-caps"), feedEl = q(".f4-feed");
  const invEl = q(".f4-invite"), lnkEl = q(".f4-invite .lnk"), movesEl = mv.querySelector(".moves"), mvTog = mv.querySelector(".mv-tog");
  const btn = (a) => q(`[data-act="${a}"]`);
  const peekEl = btn("results");   // game over card closed: this brings it back, next to Rematch (tano 12-26)
  const rvEl = q(".f4-rv2");
  const bandEl = q(".f4-band"), hzEl = q(".f4-band .hz");

  // ── state ──
  let pref = {}, lastLive = false;   // lastLive: the last online table is still there to rejoin
  try { pref = JSON.parse(localStorage.getItem(PREF_KEY) || "{}") || {}; } catch (e) {}
  let localCall = null;   // same device game callsigns (saved with the game)
  let themePref = "standard";   // color theme for your next game (local, or a table you create)
  try { const t = localStorage.getItem(THEME_KEY); if (THEME_KEYS.includes(t)) themePref = t; } catch (e) {}
  let localTheme = null;   // the local game's theme, fixed at its first move
  let tblTheme = "standard";   // online table's theme (the host's pick)
  let where = "online";   // 4 Player always opens on Online (tano); a saved local game waits under Local
  let ffaPref = !!pref.ffa;   // rules for the next game: teams or free for all
  const CLOCK_OPTS = ["5+3", "10+5", "15+10", "off"];   // minutes each + seconds added per move (same list as lib/four-table.js)
  let tcPref = CLOCK_OPTS.includes(pref.tc) ? pref.tc : "10+5";   // the clock for the next table you create
  let tc = null, clk = null, clkAt = 0, clkT = 0;   // online table: its clock setting, and time left as of clkAt
  // local clock (tano 2026-12-19): picked before the first move, starts when the first move is played
  const TC_MS = { "5+3": [300000, 3000], "10+5": [600000, 5000], "15+10": [900000, 10000] };
  let tcLocal = CLOCK_OPTS.includes(pref.tcLocal) ? pref.tcLocal : "off";
  const freshClk = () => (TC_MS[tcLocal] ? { tc: tcLocal, left: { S: TC_MS[tcLocal][0], W: TC_MS[tcLocal][0], N: TC_MS[tcLocal][0], E: TC_MS[tcLocal][0] }, at: 0 } : null);
  let clkOpen = false;   // clock menu open; picking a clock closes it (tano)
  let localClk = null;   // { tc, left: ms per seat as of `at`, at: when the mover's time started (0 = no move yet) }
  let rulePicked = false;     // online: nothing is picked until you pick. Creating without a pick opens the lobby on Free for all (tano)
  let needFlash = false, lastHL = -1, hostSeat = null;
  let st = loadLocal() || R.initial(ffaPref);    // shown game (local game, or the online game rebuilt from its moves)
  let localSt = st;
  let localPicked = !!(localSt && localSt.history && localSt.history.length);   // local starts on "Pick one" too, unless a game is underway (tano)
  if (!localCall) localCall = R.drawCalls();   // first visit, or a game saved before callsigns
  if (!localClk && !localSt.history.length) localClk = freshClk();
  let sel = null, targets = [], ang = 0, view = st.turn, flipT = null;
  // online
  let gid = null, token = null, you = null, seats = {}, ver = 0, pv = "", pollT = null, busy = false, alive = true;
  let call = null;   // this game's callsigns
  let level = "veteran";   // the table's Bogey level
  const DESKTOP = matchMedia("(min-width: 760px) and (pointer: fine)");   // Bogeys are added and drawn on desktop only for now (tano)
  let banned = false, creator = false, kickedFrom = null, swapPick = null;   // host, lobby: first seat picked for a swap
  let back = false;   // just returned from looking back: the last move isn't new, so no Bogey flies it again
  let rv = null;   // looking back through the game: how many moves are on the board (null = the final position)
  let goClosed = null, goT = null;   // game over card: the game it was closed for
  let kick = null, kickEnd = 0, kickRes = null, kickResEnd = 0, spared = [], kMenu = null, kickKey = "", kickT = null;
  let host = false, started = false, first = "S", startAt = 0, tickT = null, feed = [], seenOver = null, winSqs = [], loseSq = "", landAt = 0, loseEnd = 0, fadeEnd = 0, glitchEnd = 0, passEnd = 0, winUntil = 0;   // game end: last move lands, beaten king blinks, its team fades, winning kings blink, card
  let liveApi = o.api4p || "";
  try { const t = localStorage.getItem("tanomate-4p-api"); if (t !== null) liveApi = t; } catch (e) {}
  liveApi = liveApi.replace(/\/+$/, "");
  const API = (liveApi || o.base) + "/api/4p";
  // Cloudflare server: one WebSocket per table; every change arrives the moment it happens (Vercel has no sockets, so it polls)
  let sock = null, sockT = 0, sockTries = 0, pingT = 0;
  const sockOpen = () => sock && sock.readyState === 1;
  function connect() {
    closeSock();
    if (!liveApi || !alive || !gid || typeof WebSocket === "undefined") return;
    const id = gid, ws = new WebSocket(`${liveApi.replace(/^http/, "ws")}/api/4p/ws?id=${id}&token=${token}`);
    sock = ws;
    ws.onopen = () => { sockTries = 0; clearInterval(pingT); pingT = setInterval(() => { try { ws.send("ping"); } catch (e) {} }, 30000); };
    ws.onmessage = (e) => {
      if (sock !== ws || id !== gid || e.data === "pong") return;
      let m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m && m.seats) apply(m);
    };
    ws.onclose = () => {
      if (sock !== ws) return;
      sock = null; clearInterval(pingT);
      if (alive && gid === id) { sockT = setTimeout(connect, Math.min(15000, 500 * 2 ** sockTries++)); poll(); }   // back off, catch up by polling meanwhile
    };
  }
  function closeSock() { clearTimeout(sockT); clearInterval(pingT); if (sock) { const ws = sock; sock = null; try { ws.close(); } catch (e) {} } }

  const theme = () => (wrap.classList.contains("light") ? "light" : "dark");
  // which color theme is showing: the table's online, the game's own once a local game is underway, else your pick
  const themeKey = () => (where === "online" && gid ? tblTheme : where === "local" && localSt.history.length && localTheme ? localTheme : themePref);
  const C = () => (THEMES[themeKey()] || THEMES.standard)[st.ffa ? "ffa" : "teams"][theme()];
  const ink = (c) => inkOn(c, theme() === "light");
  const pal = () => theme() + themeKey();   // cache key part: light/dark + color theme
  // the theme can change before the game only: local until the first move, online by the host in the lobby (or before a table)
  const canTheme = () => (where === "local" ? !localSt.history.length : !gid);   // online: only before the table exists, never in the lobby (tano 12-19)
  // shown game's callsigns: online = the table's, same device = drawn per local game
  const names = () => (where === "online" && gid ? call : localCall) || ["Team A", "Team B", "Team C", "Team D"];
  const TEAM_NAME = (t) => names()[t];
  const isBot = (s) => !!(where === "online" && gid && seats[s] && seats[s].bot);
  // teams: a Bogey partnering a person is on their side and goes by the team's callsign (tano 12-26). Every other Bogey is
  // Bogey-1, 2, 3
  const partner = (s) => R.SEATS[(R.SEATS.indexOf(s) + 2) % 4];
  const ally = (s) => !st.ffa && !!(seats[partner(s)] && seats[partner(s)].taken && !seats[partner(s)].bot);
  const botNo = (s) => (isBot(s) && !ally(s) ? 1 + R.SEATS.filter((x) => isBot(x) && !ally(x) && seats[x].bot < seats[s].bot).length : 0);
  const friendNo = (s) => 1 + R.SEATS.filter((x) => isBot(x) && ally(x) && seats[x].bot < seats[s].bot).length;
  const NAME = (s) => (botNo(s) ? "Bogey-" + botNo(s) : isBot(s) ? "Friendly-" + friendNo(s) : names()[R.SEATS.indexOf(s)]);
  let levelPick = null;   // the seat whose difficulty card is up
  function drawLevel() {
    const s = levelPick, up = !!(s && host && isBot(s) && !st.over && !kick);
    pickEl.hidden = !up;
    if (!up) { pickEl.innerHTML = ""; return; }
    const key = s + NAME(s) + seats[s].level + seats[s].picked;
    if (pickEl.dataset.key === key && pickEl.firstChild) return;   // don't rebuild under the pointer
    pickEl.dataset.key = key;
    pickEl.innerHTML = `<div class="f4-kc" role="dialog" aria-label="${NAME(s)} difficulty"><div class="row lab"><span class="t">${NAME(s)} difficulty</span></div><div class="btns three">${Object.keys(LEVEL_NAMES).map((k) => `<button type="button" data-level="${k}" aria-pressed="${!!seats[s].picked && seats[s].level === k}"><span class="t">${LEVEL_NAMES[k]}</span></button>`).join("")}</div></div>`;
  }
  const savePref = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ where, game: pref.game || null, left: !!pref.left, ffa: ffaPref })); } catch (e) {} };

  function replay(moves, over, ffa, first) {
    let s = R.initial(!!ffa, first);
    for (const m of moves) {
      if (m.resign) {
        if (s.over) break;
        s = R.resign(s, m.resign);
        if (m.kick) {   // voted out: same as resigning, but it says so
          s.history[s.history.length - 1].kick = true;
          if (s.out && s.out[m.resign]) s.out[m.resign] = "kicked";
          if (s.over && s.over.result === "resign") s.over.kicked = true;
        }
        if (m.flag) {   // out of time: same as resigning, but it says so
          s.history[s.history.length - 1].flag = true;
          if (s.out && s.out[m.resign]) s.out[m.resign] = "time";
          if (s.over && s.over.result === "resign") s.over.flagged = true;
        }
        continue;
      }
      const mm = R.legal(s, m.from[0], m.from[1]).find((x) => x.to[0] === m.to[0] && x.to[1] === m.to[1]);
      if (!mm) break;
      s = R.move(s, mm);
    }
    if (over && !s.over) s.over = over;
    return s;
  }
  function loadLocal() {
    try {
      const h = JSON.parse(localStorage.getItem(LOCAL_KEY) || "null");
      if (!h) return null;
      localCall = Array.isArray(h.call) && h.call.length === 4 ? h.call : null;
      localClk = h.clk && TC_MS[h.clk.tc] && h.clk.left ? h.clk : null;
      localTheme = THEME_KEYS.includes(h.theme) ? h.theme : null;
      return replay(h.moves || [], null, h.ffa);
    } catch (e) { return null; }
  }
  function saveLocal() {
    if (!localSt.history.length) localTheme = null; else if (!localTheme) localTheme = themePref;   // the first move fixes the game's theme
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify({ ffa: !!localSt.ffa, call: localCall, clk: localClk, theme: localTheme, moves: localSt.history.map((h) => (h.resign ? { resign: h.seat, flag: h.flag || undefined } : { from: h.from, to: h.to })) })); } catch (e) {}
  }

  // ── drawing ──
  function pieceSvg(s, t, rot, dead) {
    const out = OUTLINE[theme()], col = dead ? DEAD[theme()] : C()[s][0];
    return `<svg viewBox="${-PIECE_PAD} ${-PIECE_PAD} ${1080 + 2 * PIECE_PAD} ${1080 + 2 * PIECE_PAD}" aria-hidden="true" style="--fc:${col};--ps:${out};--pd:${out};--kc:${KING_CROSS[theme()] || col};--kcs:none;transform:rotate(${rot}deg)">${o.pieces[t]}</svg>`;
  }
  const full = () => R.SEATS.every((s) => seats[s] && seats[s].taken);
  const online = () => where === "online" && gid;
  const canMove = () => !st.over && ((where === "local" && !(localClk && localClk.paused)) || (online() && you && st.turn === you && started && !counting() && !kick));
  const taken = () => R.SEATS.filter((s) => seats[s] && seats[s].taken);
  const here = () => taken().filter((s) => seats[s].online && !seats[s].left);

  // a player who resigned: their pieces go grey (dead) like a knocked-out player in free for all (tano)
  const gone = (s) => !!(st.out && st.out[s]) || (st.over && st.over.result === "resign" && st.over.loser === s);
  // Teams, game over: only the beaten team goes grey, so the piece that ended it stays in color (tano 12-26)
  const beaten = (s) => !st.ffa && !!st.over && Date.now() >= loseEnd && !!st.over.winners && !st.over.winners.includes(s);
  // online, before the game: a color stays grey until a player takes it, so you can see who's at the table (tano)
  // picking a color theme while the pieces are grey (before a table / before rules): show the colors for a moment (tano)
  let tpkT = null;
  const empty = (s) => where === "online" && gid && !started && !(seats[s] && seats[s].taken);   // grey only for empty lobby seats. Local always shows the theme colors, picked or not (tano 12-19)   // grey until there's a player (online lobby) or rules (local). Before a table: full colors, so you can see the theme (tano 12-19)
  // looking back: any time during a game (tano 12-28), and in a finished one once its card is closed (tano 12-26). View only: the game
  // carries on meanwhile. The board is drawn from that point's own state
  const canReview = () => st.history.length > 0 && (!st.over ? where === "local" || (!!online() && started && !counting()) : Date.now() >= winUntil && (where === "local" || !you || goClosed === gid + ":" + st.history.length + ":" + first));
  function step(d) {
    if (!canReview()) return;
    const n = st.history.length, at = Math.max(0, Math.min(n, (rv === null ? n : rv) + d));
    sel = null; targets = []; back = rv !== null && at === n; rv = at === n ? null : at; draw();
  }
  function drawBoard() {
    bgl.classList.toggle("f4-past", rv !== null);
    if (rv === null) return drawBoardNow();
    const live = st; st = live.history[rv].prev;
    try { drawBoardNow(); } finally { st = live; }
  }
  function drawBoardNow() {
    const face = where === "local" ? view : (you || "S");
    let rot = ROT[face];
    while (rot - ang > 180) rot -= 360;
    while (ang - rot > 180) rot += 360;
    ang = rot;
    const last = st.history[st.history.length - 1], chk = new Set();
    if (!st.over && !holding()) for (const s of R.SEATS) if (R.inCheck(st, s)) { const k = R.kingOf(st, s); if (k) chk.add(k + ""); }
    for (let r = 0; r < 14; r++) for (let c = 0; c < 14; c++) {
      if (!R.onBoard(r, c)) continue;
      const p = st.board[r][c], k = r + "," + c, cls = ["f4-sq", (r + c) % 2 ? "f4d" : "f4l"];   // f4 prefix: the main game styles .dot, .sel etc.
      if (rv === null && canMove()) cls.push("f4v");
      if (last && last.from && (last.from + "" === k || last.to + "" === k)) cls.push("f4last");
      if (sel && sel + "" === k) cls.push("f4sel");
      if (chk.has(k)) cls.push("f4chk");
      if (winSqs.includes(k) && Date.now() >= fadeEnd && Date.now() < glitchEnd) cls.push("f4win");
      if (loseSq === k && Date.now() >= landAt && Date.now() < loseEnd) cls.push("f4lose");
      if (targets.some((m) => m.to + "" === k)) cls.push(p ? "f4take" : "f4hint");
      const cell = cells[r * 14 + c], cn = cls.join(" ");
      if (cell.cls !== cn) { cell.el.className = cn; cell.cls = cn; }
      const dead = p && (p.dead || gone(p.s) || beaten(p.s) || empty(p.s)), pk = p ? `${p.s}${p.t}${dead ? 1 : 0}${rot}${pal()}${st.ffa ? 1 : 0}` : "";
      if (cell.pc !== pk) {
        let svg = svgCache.get(pk);
        if (svg === undefined) { svg = p ? pieceSvg(p.s, p.t, -rot, dead) : ""; if (svgCache.size > 400) svgCache.clear(); svgCache.set(pk, svg); }
        cell.el.innerHTML = svg; cell.pc = pk;
        // the beaten team fades to grey: its colored piece dissolves over the grey one
        if (p && Date.now() < fadeEnd && beaten(p.s)) cell.el.insertAdjacentHTML("beforeend", pieceSvg(p.s, p.t, -rot, false).replace("<svg ", '<svg class="f4-fade" '));
      }
    }
    boardEl.style.transform = `rotate(${rot}deg)`;
    // a capture just happened: the taken piece tears apart on its square (same effect as the 2 player board)
    const hl = st.history.length, lh = st.history[hl - 1];
    // a flying Bogey hasn't reached its victim yet: flyBogeys plays the take when it lands
    const onItsWay = lh && lh.from && curs[lh.seat] && flying(lh.seat);
    if (hl === lastHL + 1 && lh && lh.cap && lh.to && !onItsWay && !matchMedia("(prefers-reduced-motion: reduce)").matches) takeFx(lh.to, lh.cap, rot);
    if (rv === null) flyBogeys(rot, hl === lastHL + 1 && !back ? lh : null);
    if (rv === null) back = false;
    lastHL = hl;
  }
  function takeFx(to, cap, rot) {
    const cell = cells[to[0] * 14 + to[1]];
    const fx = document.createElement("div"); fx.className = "kill";
    fx.innerHTML = `<div class="pc">${pieceSvg(cap.s, cap.t, -rot, gone(cap.s))}</div>`.repeat(4);
    cell.el.appendChild(fx); cell.el.classList.remove("f4flash"); void cell.el.offsetWidth; cell.el.classList.add("f4flash");
    setTimeout(() => { fx.remove(); cell.el.classList.remove("f4flash"); }, o.killMs + 40);
  }
  // the Bogeys' base is the pinned box (bogey-box.js): draw() tells it who is out, and they fly from its pads
  const pad = (i) => window.__tanoBogeys && window.__tanoBogeys.pad(i);
  const tellBox = (state) => { window.__tanoBogeyChess = state; window.dispatchEvent(new Event("tano-bogeys")); };
  // the seat "Add Bogey" in the box fills: the next free one after yours, going round (null = nothing to add right now)
  const nextSeat = () => {
    if (!online() || !host || !DESKTOP.matches || st.over || botSeats().length >= BOGEY_MAX) return null;
    const i0 = you ? R.SEATS.indexOf(you) + 1 : 0;
    return [0, 1, 2, 3].map((i) => R.SEATS[(i0 + i) % 4]).find((k) => seats[k] && !seats[k].taken && !(st.out && st.out[k])) || null;
  };
  // after a game everyone lands once the kings have blinked; the winning side's Bogeys stay up for their pass
  const winSeats = () => { const ov = st.over; return !ov ? [] : ov.result === "ffa" ? [ov.winner] : ov.winners || (ov.loser ? R.SEATS.filter((s) => R.TEAM[s] !== R.TEAM[ov.loser]) : []); };
  const upNow = (k) => !st.over || Date.now() < (winSeats().includes(k) ? passEnd : glitchEnd);
  const away = new Set();   // knocked out, still limping home: its pad stays empty
  const flying = (k) => !!(online() && DESKTOP.matches && upNow(k) && seats[k] && seats[k].bot && seats[k].picked && !(st.out && st.out[k]));
  const botSeats = () => R.SEATS.filter((k) => seats[k] && seats[k].bot).sort((a, b) => seats[a].bot - seats[b].bot);
  function drawBase() {
    const on = online() && DESKTOP.matches, bots = on ? botSeats() : [], next = nextSeat();
    const full = bots.length >= BOGEY_MAX;
    tellBox({
      out: Array.from({ length: BOGEY_MAX }, (_, i) => !!bots[i] && (flying(bots[i]) || away.has(bots[i]))),
      add: { on: !!next, note: next ? "" : where !== "online" ? "Online only" : !gid ? "Create a table first" : !host ? "Host only" : full ? "All three are in" : "No open seat" },
      match: gid && !(st.over && host) ? { on: false, note: "Leave this table first" } : { on: true, note: "Teams" },
      run() { const k = nextSeat(); if (k) { kMenu = null; levelPick = k; send("bot", { seat: k, on: true }); } },
    });
  }
  // each Bogey has a cursor on the board. It waits in the pinned box, flies out to its seat once it has a difficulty, carries its
  // pieces on its turn, and flies home when it is removed, knocked out or the game ends
  function flyBogeys(rot, mv) {
    const show = online() && DESKTOP.matches, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const list = show ? R.SEATS.filter(flying) : [];
    if (show) Object.assign(bgl.style, { left: boardEl.offsetLeft + "px", top: boardEl.offsetTop + "px", width: boardEl.offsetWidth + "px", height: boardEl.offsetHeight + "px" });
    const turns = ((Math.round(-rot / 90) % 4) + 4) % 4;
    const spot = (r, c) => { for (let i = 0; i < turns; i++) [r, c] = [13 - c, r]; return [r, c]; };
    const put = (el, [r, c]) => { el.style.left = (c + .5) / .14 + "%"; el.style.top = (r + .5) / .14 + "%"; };
    // its pad in the box, in board squares, and the point just above it where it takes off and lands
    const at2 = (el, home) => {
      if (!el) return home;
      const a = el.getBoundingClientRect(), b = bgl.getBoundingClientRect();
      return a.width && b.width ? [(a.top + a.height / 2 - b.top) / b.height * 14 - .5, (a.left + a.width / 2 - b.left) / b.width * 14 - .5] : home;
    };
    const dock = (i, home) => at2(pad(i), home), lift = (i, home) => { const [r, c] = dock(i, home); return [r - (pad(i) ? 1 : 0), c]; };
    const bots = show ? botSeats() : [];
    flySpot = spot;
    for (const k in curs) {
      if (list.includes(k)) continue;
      const out = show && st.out && st.out[k];
      if (out && (holding() || Date.now() < landAt)) continue;   // the move that beat it is still in the air
      const cu = curs[k]; delete curs[k]; clearTimeout(cu.wT); clearTimeout(cu.sayT); dropBogey(cu); cu.el.classList.remove("evade", "cover", "bingo");
      if (!show) { cu.el.remove(); continue; }
      if (out && !calm) eject(k, cu); else goHome(cu);
    }
    // the one on a king keeps its spot, then the last one to move; the others make room so no two Bogeys or names overlap
    const lastSeat = (st.history[st.history.length - 1] || {}).seat, rank = (k) => (curs[k] && curs[k].guard ? 0 : k === lastSeat ? 1 : 2);
    const placed = [];
    list.sort((a, b) => rank(a) - rank(b)).forEach((k) => {
      let cu = curs[k];
      const i = bots.indexOf(k);
      const launch = !cu;
      if (launch) {
        const el = document.createElement("div"); el.className = "f4-cur";
        el.innerHTML = `<div class="bob"><div class="nose"><i class="jet"></i>${BOGEY_MARK}</div><span></span></div>`;
        Object.assign(el.firstChild.style, { animationDelay: (-3 * Math.random()).toFixed(2) + "s", animationDuration: (1.2 + Math.random() * 1.1).toFixed(2) + "s" });   // each hovers at its own pace
        bgl.appendChild(el);
        cu = curs[k] = { el, home: roam(k), wT: 0, at: null, ghost: null, cell: null, t: [], ang: 0, face: 0 };
        turn(cu, -90); put(el, dock(i, spot(...cu.home))); void el.offsetWidth; cu.taxi = true; patrol(k, 1300 + Math.random() * 1500);
      }
      cu.el.classList.toggle("ally", ally(k)); cu.slot = i;
      mood(k, cu, calm);
      const at = spot(...(mv && mv.seat === k && mv.from ? mv.to : cu.guard || cu.at || cu.home));   // the others clear its landing spot as it takes off
      const right = at[1] < 6.5, evading = !!(cu.guard && cu.evade);
      if (evading) at[1] += right ? .76 : -.76;   // beside its king on the inner side, nose away from it, so the name runs clear of the king
      if (!(cu.taxi && !launch)) {
        const wide = cu.guard && !cu.evade ? .85 : 0;   // it circles, so it needs more room
        const half = (x) => (evading ? !right : !cu.guard && west(x));   // circling a king it flies nose first
        const spots = NUDGE.map(([r, c]) => [at[0] + r, at[1] + c]).filter(([r, c], i) => !i || (r > -.4 && r < 13.4 && c > -.3 && c < 13.3));
        const free = spots.find((x) => placed.every((q) => clear([...x, 0, half(x)], q, wide + q[2])));
        if (free) { at[0] = free[0]; at[1] = free[1]; }
        settle(cu, at, wide, half(at)); placed.push(cu.rest);
        if (!cu.el.classList.contains("thrust")) turn(cu, cu.face);
      } else if (cu.rest) placed.push(cu.rest);
      if (!(mv && mv.seat === k && mv.from) && !cu.ghost && !(cu.taxi && !launch)) {
        if (launch) {   // straight up out of the box, then off to its seat
          const pad = dock(i, at), off = lift(i, at);
          aim(cu, pad, off); put(cu.el, off);
          cu.t = [setTimeout(() => { aim(cu, off, at); put(cu.el, at); }, 480), setTimeout(() => dropBogey(cu), 980)];
        } else {
          if (cu.moved) { aim(cu, posOf(cu), at); cu.t.push(setTimeout(() => dropBogey(cu), 460)); }   // off to a king in check, or back again
          put(cu.el, at);
        }
      }
      cu.moved = false;
    });
    // lock-on brackets stay on a king while it is in check
    for (const s in locks) {
      const kg = show && (st.over ? Date.now() < loseEnd : R.inCheck(st, s) || holding()) && R.kingOf(st, s);
      if (kg) put(locks[s], spot(...kg)); else { locks[s].remove(); delete locks[s]; }
    }
    // you took a queen or a rook: your Friendly dips its wings
    if (mv && mv.cap && !calm && !gone(mv.cap.s) && (mv.cap.t === "q" || mv.cap.t === "r")) { const f = partner(mv.seat); if (curs[f] && ally(f) && !curs[f].taxi) { say(f, "Salute", 1500); show1(curs[f], "dip"); } }
    const cu = mv && mv.from && curs[mv.seat];
    if (!cu || calm) { if (cu && mv) cu.at = mv.to; return; }
    dropBogey(cu);
    const cell = cells[mv.to[0] * 14 + mv.to[1]].el, ghost = document.createElement("div");
    ghost.className = "f4-ghost"; ghost.innerHTML = pieceSvg(mv.seat, mv.piece, 0, false);
    put(ghost, spot(...mv.from)); bgl.insertBefore(ghost, cu.el);
    if (mv.cap) {
      const v = document.createElement("div"); v.className = "f4-ghost"; v.innerHTML = pieceSvg(mv.cap.s, mv.cap.t, 0, gone(mv.cap.s));
      put(v, spot(...mv.to)); bgl.insertBefore(v, ghost); cu.victim = v;
    }
    const was = posOf(cu); cu.guard = null; settle(cu, spot(...mv.to));
    cell.dataset.fly = "1"; cu.ghost = ghost; cu.cell = cell; cu.at = mv.to; clearTimeout(cu.wT);
    put(cu.el, spot(...mv.from));
    // nose toward where it's headed, jet on; it levels out on arrival. A take is a victory roll, a check locks on to the king
    aim(cu, was, spot(...mv.from));
    cu.t = [setTimeout(() => { aim(cu, spot(...mv.from), spot(...mv.to)); put(ghost, spot(...mv.to)); put(cu.el, spot(...mv.to)); }, 480),
      setTimeout(() => {
        dropBogey(cu);
        if (mv.cap) { takeFx(mv.to, mv.cap, rot); show1(cu, "roll"); say(mv.seat, "Splash", 1400); }
        const hit = R.SEATS.filter((s) => (st.ffa ? s !== mv.seat : R.TEAM[s] !== R.TEAM[mv.seat]) && !(mv.prev && R.inCheck(mv.prev, s)) && R.inCheck(st, s));
        for (const s of hit) {
          if (locks[s]) locks[s].remove();
          const el = locks[s] = document.createElement("div"); el.className = "f4-lock"; put(el, spot(...R.kingOf(st, s))); bgl.insertBefore(el, bgl.firstChild);
        }
        if (hit.length) say(mv.seat, "Lock", 1700);
      }, FLY_MS)];
  }
  // ── event moves ──
  const locks = {};
  let scrambled = false;
  // where a Bogey is on screen right now, in board squares (also halfway through a flight)
  const posOf = (cu) => [cu.el.offsetTop / (bgl.clientHeight || 1) * 14 - .5, cu.el.offsetLeft / (bgl.clientWidth || 1) * 14 - .5];
  const putAt = (cu, [r, c], ms, ease) => { cu.el.style.transitionDuration = `${ms}ms, ${ms}ms, .3s`; cu.el.style.transitionTimingFunction = ease || ""; cu.el.style.left = (c + .5) / .14 + "%"; cu.el.style.top = (r + .5) / .14 + "%"; };
  // its label: a HUD word for a moment, else what it is busy with, else its name
  function label(k, cu) {
    const w = cu.word || (cu.evade ? "Evade" : cu.guard ? "Defend" : ""), el = cu.el.querySelector("span"), t = w || NAME(k);
    if (el.textContent === t) return;
    el.textContent = t; el.classList.remove("hud");
    if (w) { void el.offsetWidth; el.classList.add("hud"); }
  }
  function say(k, word, ms) {
    const cu = curs[k]; if (!cu) return;
    cu.word = word; clearTimeout(cu.sayT); label(k, cu);
    cu.sayT = setTimeout(() => { cu.word = ""; if (alive && curs[k] === cu) label(k, cu); }, ms);
  }
  // what the position asks of it: its own king in check, your king in check (Friendly), or nearly out of pieces
  function mood(k, cu, calm) {
    if (!calm && !holding()) {
      const live = started && !st.over && !cu.taxi, evade = live && R.inCheck(st, k);
      // in check it goes to its own king and blinks there; a Friendly covers your king, but only once it is your turn: before that it
      // may still have its own move to make, and it would come, leave and come back (tano 12-26)
      const vip = partner(k), guard = evade ? R.kingOf(st, k) : live && ally(k) && st.turn === vip && R.inCheck(st, vip) ? R.kingOf(st, vip) : null;
      if ((guard || "") + "" !== (cu.guard || "") + "") { cu.guard = guard; cu.moved = true; }
      cu.evade = evade;
      let n = 0;
      if (started && !st.over) for (const row of st.board) for (const p of row) if (p && p.s === k && !p.dead) n++;
      const low = n > 0 && n <= BINGO_AT;
      if (low && !cu.bingo) say(k, "Bingo", 1700);
      cu.bingo = low;
    }
    const c = cu.el.classList;
    c.toggle("evade", !!cu.evade); c.toggle("cover", !!cu.guard && !cu.evade); c.toggle("bingo", !!cu.bingo);
    cu.el.style.setProperty("--sq", bgl.clientWidth / 14 + "px");
    label(k, cu);
  }
  // roll = victory roll, dip = wings left and right
  function show1(cu, kind) {
    const nose = cu.el.querySelector(".nose"), dir = `rotate(${cu.ang}deg) `; if (!nose.animate) return;
    const f = kind === "roll" ? [1, -1, 1, -1, 1].map((y) => ({ transform: dir + `scaleY(${y})` })) : [0, -32, 32, -32, 32, 0].map((a) => ({ transform: dir + `rotate(${a}deg)` }));
    nose.animate(f, { duration: kind === "roll" ? 700 : 1100, easing: "ease-in-out" });
  }
  // knocked out: it spins where it is, then limps home with no jet
  function eject(k, cu) {
    const el = cu.el, tag = el.querySelector("span");
    away.add(k); tag.textContent = "Eject"; tag.classList.remove("hud"); void tag.offsetWidth; tag.classList.add("hud");
    const nose = el.querySelector(".nose"); if (nose.animate) nose.animate([{ transform: `rotate(${cu.ang}deg)` }, { transform: `rotate(${cu.ang + 1080}deg)` }], { duration: 1000, easing: "cubic-bezier(.2,.6,.4,1)" });
    setTimeout(() => { goHome(cu, { slow: 2, tag: "Eject" }); away.delete(k); if (alive) draw(); }, 1050);
  }
  // back to the pinned box, which flies it the last stretch: the box is on the page, not on the board
  function goHome(cu, how) {
    const b = window.__tanoBogeys, r = bgl.getBoundingClientRect();
    if (b && b.land && r.width) b.land(cu.slot, r.left + cu.el.offsetLeft, r.top + cu.el.offsetTop, cu.ang, how);
    cu.el.remove();
  }
  // the countdown: the Bogeys that are out meet in the middle, then break off to their own sides
  function scramble() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ks = Object.keys(curs), n = ks.length;
    ks.forEach((k, i) => {
      const cu = curs[k], mid = [6.5 + (i - (n - 1) / 2) * 1.1, 6.5 - (n === 3 && i !== 1 ? .8 : 0)];
      dropBogey(cu); clearTimeout(cu.wT); cu.taxi = true; say(k, "Scramble", 1700);
      aim(cu, posOf(cu), mid); putAt(cu, mid, 750);
      cu.t = [setTimeout(() => { cu.el.classList.remove("thrust"); turn(cu, cu.face); }, 760),
        setTimeout(() => { cu.home = openHome(k); const to = flySpot(...cu.home); settle(cu, to); aim(cu, mid, to); putAt(cu, to, 700); }, 1350 + i * 140),
        setTimeout(() => { dropBogey(cu); if (curs[k] === cu && !cu.at) patrol(k, 900 + Math.random() * 1500); }, 2080 + i * 140)];
    });
  }
  // the winning side's Bogeys cross the board, side by side when there are two
  function victoryPass() {
    const ks = Object.keys(curs).filter((k) => winSeats().includes(k)), n = ks.length;
    ks.forEach((k, i) => {
      const cu = curs[k], r = 6.5 + (i - (n - 1) / 2) * 1.5, a = [r, .2], z = [r, 13.4];
      dropBogey(cu); clearTimeout(cu.wT); cu.taxi = true;
      aim(cu, posOf(cu), a); putAt(cu, a, 480);
      cu.t = [setTimeout(() => { aim(cu, a, z); putAt(cu, z, 900, "cubic-bezier(.4,0,.8,1)"); }, 500)];
    });
  }
  function aim(cu, from, to) {
    cu.el.classList.add("thrust");
    turn(cu, Math.round(Math.atan2(to[0] - from[0], to[1] - from[1]) * 180 / Math.PI));
  }
  // turn the nose the short way round
  function turn(cu, deg) {
    cu.ang += ((deg - cu.ang) % 360 + 540) % 360 - 180;
    cu.el.querySelector(".nose").style.transform = cu.ang ? `rotate(${cu.ang}deg)` : "";
  }
  // a hovering Bogey points at the board's vertical center line from wherever it is on your screen: left half faces right, right half
  // faces left with its name flush right. Whose side it plays makes no difference (tano 12-28)
  const west = (at) => at[1] > 6.5;
  function settle(cu, at, wide = 0, left = west(at)) {
    cu.west = left; cu.face = left ? 180 : 0; cu.rest = [at[0], at[1], wide, left]; cu.el.classList.toggle("west", left);
  }
  // before its first move a Bogey patrols its own side: a random start, then it keeps drifting to new spots at its own pace (tano 12-26)
  let flySpot = null;
  // two cursors are clear of each other when neither the triangles nor the names touch (in board squares; a name is about two wide)
  // entry 3 = faces left, so its name runs to the left
  const clear = (a, b, more) => Math.abs(a[0] - b[0]) >= .85 + (more || 0) || Math.abs(a[1] + (a[3] ? -.8 : .8) - b[1] - (b[3] ? -.8 : .8)) >= 2.1 + (more || 0);
  const NUDGE = [[0, 0], [.9, 0], [-.9, 0], [0, 2.1], [0, -2.1], [1.75, 0], [-1.75, 0], [.9, 2.1], [-.9, -2.1], [2.6, 0], [-2.6, 0], [.9, -2.1], [-.9, 2.1], [0, 3.7], [0, -3.7]];
  const openHome = (k) => { let h; for (let i = 0; i < 20; i++) { h = roam(k); const x = flySpot(...h); if (Object.keys(curs).every((j) => j === k || !curs[j].rest || clear([...x, 0, west(x)], curs[j].rest, curs[j].rest[2]))) break; } return h; };
  const roam = (k) => { const along = 3 + Math.random() * 7, deep = -.2 + Math.random() * 2.4; return { S: [13 - deep, along], N: [deep, along], W: [along, deep], E: [along, 13 - deep] }[k]; };
  function patrol(k, wait) {
    const cu = curs[k]; clearTimeout(cu.wT);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    cu.wT = setTimeout(() => {
      if (!alive || curs[k] !== cu || cu.at || st.over) return;   // it has a piece to follow now
      if (!cu.ghost && !cu.taxi && !cu.guard && !document.hidden) {
        const from = flySpot(...cu.home); cu.home = openHome(k);
        const to = flySpot(...cu.home), far = Math.hypot(to[0] - from[0], to[1] - from[1]), ms = Math.round(500 + far * 170); settle(cu, to);
        cu.el.style.transitionDuration = `${ms}ms, ${ms}ms, .3s`;
        aim(cu, from, to); cu.el.style.left = (to[1] + .5) / .14 + "%"; cu.el.style.top = (to[0] + .5) / .14 + "%";
        cu.t.push(setTimeout(() => dropBogey(cu), ms));
      }
      patrol(k, 1800 + Math.random() * 3400);
    }, wait);
  }
  function dropBogey(cu) {
    cu.el.style.transitionDuration = cu.el.style.transitionTimingFunction = "";
    cu.t.forEach(clearTimeout); cu.t = []; cu.taxi = false;
    if (cu.ghost) { cu.ghost.remove(); cu.ghost = null; }
    if (cu.victim) { cu.victim.remove(); cu.victim = null; }
    if (cu.cell) { delete cu.cell.dataset.fly; cu.cell = null; }
    cu.el.classList.remove("thrust"); turn(cu, cu.face);
  }

  // a player in a sentence = their color swatch (no color names on screen; the name is only read out by screen readers)
  const chip = (s) => `<i class="f4-chip" style="background:${C()[s][0]}" role="img" aria-label="${C()[s][1]}"></i>`;
  const many = (a) => a.map(chip).join(" ");

  function overText(ov) {
    const side = mySide();
    if (side !== null) {
      const [m0, s0] = overPlain(ov);
      return [side ? "Victory" : "Defeat", `${m0.replace(/!$/, "")}. ${s0}`];
    }
    return overPlain(ov);
  }
  function overPlain(ov) {
    if (ov.result === "ffa") return [`${chip(ov.winner)} ${NAME(ov.winner)} wins${you === ov.winner ? "!" : ""}`, "Last king standing."];
    if (ov.result === "stalemate") return ["Draw", `${chip(ov.loser)} has no legal moves.`];
    if (ov.why === "ended") return ["Game ended", "Only Bogeys were still playing."];
    if (ov.result === "draw") return ["Draw", ov.why === "repeat" ? "Same position three times." : ov.why === "quiet" ? "50 rounds with nothing taken." : "Agreed by everyone still playing."];
    const winTeam = ov.winners ? R.TEAM[ov.winners[0]] : 1 - R.TEAM[ov.loser];
    const main = `${TEAM_NAME(winTeam)} wins${you && R.TEAM[you] === winTeam ? "!" : ""}`;
    const sub = ov.result === "mate" ? `${chip(ov.loser)} is checkmated.` : ov.result === "resign" ? `${chip(ov.loser)} ${ov.kicked ? "was kicked" : ov.flagged ? "ran out of time" : "resigned"}.` : `${chip(ov.loser)} lost their king.`;
    return [main, sub];
  }

  // heading ring: glide the short way round, trail + two ghosts behind, then a stepped lock-in flicker
  const CMP_BASE = { N: 0, E: 90, S: 180, W: 270 };   // each seat's side on the unturned board, clockwise from the top
  let cmpA = null, cmpRaf = 0, cmpNow = 0, cmpFrac = 1, cmpT = 0, cmpLastK = "";   // cmpNow: angle drawn right now
  const cmpPt = (a) => { const t = a * Math.PI / 180; return [(50 + 46 * Math.sin(t)).toFixed(2), (50 - 46 * Math.cos(t)).toFixed(2)]; };
  const cmpArc = (a0, a1) => { const [x0, y0] = cmpPt(a0), [x1, y1] = cmpPt(a1), d = a1 - a0; return `M${x0} ${y0} A46 46 0 ${Math.abs(d) > 180 ? 1 : 0} ${d > 0 ? 1 : 0} ${x1} ${y1}`; };
  const cmpEase = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function heading(target) {
    const [g1, g2, m] = cmpEl.querySelectorAll("svg > g"), tr = cmpEl.querySelector(".trail");
    const put = (g, a) => g.setAttribute("transform", `rotate(${a} 50 50)`);
    if (cmpA === null || matchMedia("(prefers-reduced-motion: reduce)").matches) { cmpA = cmpNow = target; [g1, g2, m].forEach((g) => put(g, target)); cmpBand(); return; }
    const d = ((target - cmpA) % 360 + 540) % 360 - 180;
    if (!d) return;
    const a0 = cmpA; cmpA += d;
    cancelAnimationFrame(cmpRaf);
    const T = Math.min(620, 260 + Math.abs(d) * 2.2), t0 = performance.now();
    cmpEl.classList.add("moving"); tr.classList.add("on"); m.classList.remove("lock");
    const f = (now) => {
      const t = Math.min(1, (now - t0) / T), a = a0 + d * cmpEase(t);
      put(m, a); cmpNow = a; cmpBand(); put(g1, a0 + d * cmpEase(Math.max(0, t - 0.08))); put(g2, a0 + d * cmpEase(Math.max(0, t - 0.16)));
      tr.setAttribute("d", cmpArc(a0 + d * cmpEase(Math.max(0, t - 0.35)), a));
      if (t < 1) cmpRaf = requestAnimationFrame(f);
      else { cmpEl.classList.remove("moving"); tr.classList.remove("on"); void m.getBBox(); m.classList.add("lock"); }
    };
    cmpRaf = requestAnimationFrame(f);
  }

  // time band on the ring: centered on the marker, half-width = 180° x share of the starting time left (never under 4°)
  // local: what's left runs from the drained edge clockwise back to 12 (empties clockwise from 12, like a timer)
  function cmpBand() {
    const loc = where === "local";
    if (loc ? !localClk : !clk || !TC_MS[tc]) { cmpTm.setAttribute("d", ""); return; }
    if (cmpFrac >= 0.9995) { cmpTm.setAttribute("d", "M50 4 A46 46 0 1 1 49.99 4"); return; }
    if (loc) { cmpTm.setAttribute("d", cmpFrac <= 0 ? "" : cmpArc(360 * (1 - cmpFrac), 360)); return; }
    const h = Math.max(4, 180 * cmpFrac);
    cmpTm.setAttribute("d", cmpArc(cmpNow - h, cmpNow + h));
  }
  // local clock: time left for seat k right now
  const locLeft = (k) => { const c = localClk, run = c && c.at && !c.paused && !st.over ? st.turn : null; return c.left[k] - (k === run ? Math.max(0, Date.now() - c.at) : 0); };
  // compass text: the mover's time in the middle (no clock: how long this turn has taken so far), one line under it
  function cmpText() {
    clearTimeout(cmpT);
    if (cmpEl.hidden) return;
    const now = Date.now(), k = up4(), mine = cmpEl.classList.contains("mine");
    const inCheck = !st.over && !holding() && R.inCheck(st, k);
    if (where === "local") {
      if (!localClk) return;
      const left = locLeft(k);
      cmpFrac = Math.min(1, Math.max(0, left / TC_MS[localClk.tc][0]));
      cmpBand();
      setCt(fmtClk(left));
      cmpCt.classList.toggle("low", left < 30000);
      cmpCt.classList.remove("off");
      cmpCl.textContent = localClk.paused ? "Paused" : inCheck ? "Check" : "";
      cmpCt.classList.remove("inf");
      cmpCt.setAttribute("y", cmpCl.textContent ? 54.5 : 57.5);
      cmpCl.classList.toggle("hot", inCheck && !localClk.paused);
      if (alive && !st.over) cmpT = setTimeout(cmpText, 250);
      return;
    }
    const bot = isBot(k), timed = !!(clk && TC_MS[tc]) && !bot;   // a Bogey has all the time there is
    if (!timed) cmpTm.setAttribute("d", "");
    let left = 0;
    if (timed) {
      const run = st.over || kick ? null : clk.run;
      left = clk.left[k] - (k === run ? Math.max(0, now - clkAt) : 0);
      cmpFrac = Math.min(1, Math.max(0, left / TC_MS[tc][0]));
      cmpBand();
    }
    setCt(timed ? fmtClk(left) : "\u221e");   // no time limit, person or Bogey: \u221e, never a count up (tano 12-26)
    cmpCt.classList.toggle("inf", !timed);
    cmpCt.classList.toggle("low", timed && left < 30000);
    cmpCt.classList.toggle("off", !timed);
    const yours = you && clk && TC_MS[tc] && clk.left[you] != null ? clk.left[you] - (you === clk.run && !kick ? Math.max(0, now - clkAt) : 0) : null;
    cmpCl.textContent = inCheck ? "Check" : mine ? "Your move" : yours != null && !(st.out && st.out[you]) ? `You ${fmtClk(yours)}` : "";
    cmpCl.classList.toggle("hot", inCheck);
    cmpCt.setAttribute("y", cmpCl.textContent ? (timed ? 54.5 : 59) : timed ? 57.5 : 63.5);   // ∞ sits higher in its line than digits
    if (alive && !st.over) cmpT = setTimeout(cmpText, 250);
  }

  // chess clock: the seat rows show m:ss; only the ticking clock changes, so this just rewrites those few numbers
  const fmtClk = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
  function tickClocks() {
    clearTimeout(clkT);
    const loc = where === "local";
    const c = loc ? localClk : clk;
    if (!c) return;
    const now = Date.now(), at = loc ? c.at : clkAt;
    const run = st.over || (!loc && kick) || (loc && (!at || c.paused)) || holding() ? null : loc ? st.turn : c.run;
    // local: the player up runs out of time = out, like resigning (Teams: their teammate plays on)
    if (loc && run && c.left[run] - (now - at) <= 0) {
      const was = st.turn;
      localClk.left[run] = 0; localClk.at = now;
      st = localSt = R.resign(st, run);
      st.history[st.history.length - 1].flag = true;
      if (st.out && st.out[run]) st.out[run] = "time";
      if (st.over && st.over.result === "resign") st.over.flagged = true;
      sel = null; targets = []; saveLocal(); draw();
      if (st.turn !== was) turnTo(st.turn);
      return;
    }
    panel.querySelectorAll(where === "local" ? ".f4-band [data-clk], .f4-seats [data-clk]" : ".f4-seats [data-clk]").forEach((e) => {
      const k = e.dataset.clk, left = c.left[k] - (k === run ? Math.max(0, now - at) : 0);
      e.textContent = fmtClk(left);
      e.classList.toggle("run", k === run);
      e.classList.toggle("low", (loc ? k === run : k === you) && left < 30000 && !st.over);
    });
    if (run && alive) clkT = setTimeout(tickClocks, 250);
  }
  // local: charge the player who just moved (the first move only starts the clock), then the next player's time runs
  function localTick(mover) {
    if (!localClk) return;
    const now = Date.now();
    if (localClk.at) localClk.left[mover] = Math.max(0, localClk.left[mover] - (now - localClk.at)) + TC_MS[localClk.tc][1];
    localClk.at = now;
  }

  // a Bogey's move reaches the page before its cursor has carried the piece across. Until it lands, the clock, the ring and the
  // band stay on the Bogey (tano 12-26); the server starts the next player's time at the same moment
  let holdUntil = 0, holdSeat = null, holdT = 0;
  const holding = () => !!holdSeat && Date.now() < holdUntil;
  const up4 = () => (holding() ? holdSeat : st.turn);   // whose turn the page shows
  function holdFor(seat) {
    clearTimeout(holdT); holdSeat = seat; holdUntil = seat ? Date.now() + FLY_MS : 0;
    if (seat) holdT = setTimeout(() => { holdSeat = null; if (alive) draw(); }, FLY_MS + 10);
  }
  function drawReview() {
    const up = canReview(), n = st.history.length, at = rv === null ? n : rv;
    rvEl.hidden = !up; if (!up) return;
    const nb = rvEl.querySelector(".n"), past = rv !== null;
    nb.innerHTML = past ? `<span class="ln">Move ${at} / ${n}${st.over ? "" : "<i></i>"}</span>` : st.over ? `Move ${n} / ${n}` : `Move ${n}`;
    nb.disabled = !past; nb.title = past ? (st.over ? "Last move" : "Back to the game") : "";
    rvEl.querySelector('[data-step="-1"]').disabled = at === 0; rvEl.querySelector('[data-step="1"]').disabled = at === n;
  }
  // a stem from the bracket to each option between the first and last (those two have the bracket's own ends)
  function stems(d, os) {
    const top = parseFloat(d.style.getPropertyValue("--bt")) + 1;
    d.style.setProperty("--st", [...os].slice(1, -1).map((b) => `linear-gradient(var(--btn-line), var(--btn-line)) 0 ${Math.round(b.offsetTop + b.offsetHeight / 2 - top)}px / 100% 1px no-repeat`).join(",") || "none");
  }
  const numCap = () => { capCv.font = `100px ${o.num || o.mono}`; panel.style.setProperty("--numcap", (capCv.measureText("0").actualBoundingBoxAscent / 100).toFixed(3)); };
  numCap();
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", () => { numCap(); centreCaps(panel.querySelectorAll(".f4-copt")); });
  function draw() {
    if (rv !== null && (!canReview() || rv >= st.history.length)) rv = null;
    drawBoard();
    drawReview();
    { const k = themeKey(), lk = !canTheme(), nm = (THEMES[k] || THEMES.standard).name;
      if (thmW.textContent !== nm) thmW.textContent = nm;
      thmEl.classList.toggle("lk", lk);
      thmEl.querySelectorAll("button").forEach((b) => { b.disabled = lk; b.tabIndex = lk ? -1 : 0; });
      thmEl.title = lk ? "Colors are set for this game" : ""; }
    const S = C();
    const outs = Object.keys(st.out || {});
    const outLine = st.ffa && outs.length && !st.over ? `${many(outs)} ${outs.length > 1 ? "are" : "is"} out. ` : "";
    let main = "", sub = "";
    const inC = st.over ? [] : R.SEATS.filter((s) => R.inCheck(st, s));
    const checkLine = inC.length ? `${many(inC)} ${inC.length > 1 ? "are" : "is"} in check.` : "";
    if (where === "online" && !gid) {
      main = "Play online";
      sub = "Four players, one board.";   // same line online and local; the rules live behind the (i) (tano)
    } else if (where === "local" && !localPicked) {
      main = "Pass and play";
      sub = "Four players, one board.";
    } else if (st.over) {
      [main, sub] = overText(st.over);
      if (online() && you) {
        const rv = taken().filter((s) => seats[s].rematch).length;
        sub += ` Rematch ${rv}/4.` + (seats[you] && seats[you].rematch ? " Waiting on the others." : "");
      }
    } else if (online() && !started) {
      // lobby: the number counts players who are actually here right now
      const n = here().length;
      if (!you) { main = `Table ${n}/4`; sub = host ? "Pick your color, then send the invite." : "Pick a color to join."; }
      else if (!full()) { main = `Table ${n}/4`; sub = host ? "Send the invite. Everyone taps Ready once all four are in." : "You're in. Ready up as soon as all four players are here."; }
      else {
        const rc = taken().filter((s) => seats[s].ready).length;
        main = `Ready ${rc}/4`;
        sub = seats[you].ready ? "You're ready. Waiting on the others." : "Tap Ready to start.";
      }
    } else if (online() && counting()) {
      main = `Starting in ${Math.ceil((startAt - Date.now()) / 1000)}`;
      sub = `${chip(st.turn)} moves first${st.turn === you ? ": that's you" : ""}.`;
    } else {
      main = where === "online" && st.turn === you ? "Your move" : st.ffa ? `${chip(st.turn)} ${NAME(st.turn)} to move` : `${TEAM_NAME(R.TEAM[st.turn])} ${chip(st.turn)} to move`;
      const meLine = you ? (st.ffa ? (st.out[you] ? "You're out. Stay and watch." : `You're ${chip(you)}.`) : `You're ${chip(you)} on ${TEAM_NAME(R.TEAM[you])}.`) : "Watching.";
      sub = checkLine || outLine + (where === "online" ? meLine : "");
    }
    mainEl.innerHTML = main;
    mainEl.classList.toggle("f4-big", mySide() !== null);
    // your move (online): pink frame around the board + pink status; a buzz on phones that support it; the tab title says so
    const mine = !!(online() && you && started && !counting() && !st.over && up4() === you);
    box.classList.toggle("f4-yours", mine);
    mainEl.classList.toggle("f4-you", mine);
    if (mine && !wasMine) { try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} }
    wasMine = mine; showTitle();
    subEl.innerHTML = sub;
    // rules card (opened from the corner (i)). Beside the title there's a second (i) only until Teams / Free for all is picked (tano)
    { const picked = where === "local" ? localPicked : online() || rulePicked, ffa = where === "local" || online() ? !!st.ffa : ffaPref;
      if (!picked) mainEl.insertAdjacentHTML("beforeend", `<button type="button" class="f4-i" aria-label="Rules" title="Rules" aria-controls="f4-rules">${INFO_ICON}</button>`);
      infoEl.setAttribute("aria-expanded", String(rulesOpen)); rulesEl.hidden = !rulesOpen;
      rulesEl.querySelectorAll("[data-rm]").forEach((e) => { e.hidden = picked && (e.dataset.rm === "ffa") !== ffa; }); }
    // whose move: the hazard band (local + online) replaces the "X to move" line and the pink dot
    const banded = !st.over && ((where === "local" && localPicked) || !!(online() && started && !counting()));
    bandEl.hidden = !banded; mainEl.hidden = banded; panel.classList.toggle("f4-banded", banded);
    bandEl.querySelector(".tms").hidden = !(where === "local" && localClk);   // local clock: each player's time under their stroke
    if (banded) {
      hzEl.style.setProperty("--hc", S[up4()][0]);   // always the mover's piece color, yours too (tano: no pink band)
      hzEl.classList.toggle("mine", mine);
      const who = st.ffa ? NAME(up4()) : TEAM_NAME(R.TEAM[up4()]);
      hzEl.firstElementChild.textContent = mine ? "Your move" : who;
      const paused = where === "local" && localClk && localClk.paused;
      hzEl.lastElementChild.textContent = paused ? "Paused" : mine ? who : "To move";
      hzEl.classList.toggle("paused", !!paused);
      hzEl.setAttribute("aria-label", mine ? "Your move" : `${S[up4()][1]}, ${who}, to move`);
      bandEl.querySelectorAll(".segs i").forEach((e) => {
        const k = e.dataset.s;
        e.style.setProperty("--sc", S[k][0]);
        e.className = (k === up4() ? "up" : "") + (st.out && st.out[k] ? " out" : "") + (online() && k === you ? " me" : "");
      });
      const beam = bandEl.querySelector(".segs b");
      beam.style.setProperty("--at", R.SEATS.indexOf(up4())); beam.style.setProperty("--sc", S[up4()][0]);
    }
    // online: the heading ring points at the mover's side. Local (only with a clock): no marker, no turning, just the
    // player up's color + time, since the board already turns to them
    const cmpLoc = where === "local";
    const showCmp = banded && (where === "online" || (cmpLoc && !!localClk));
    cmpEl.hidden = !showCmp;
    cmpEl.classList.toggle("loc", cmpLoc);
    if (showCmp) {
      if (cmpLoc && cmpLastK && cmpLastK !== up4() && !matchMedia("(prefers-reduced-motion: reduce)").matches) { cmpEl.classList.remove("swap"); void cmpEl.offsetWidth; cmpEl.classList.add("swap"); }
      cmpLastK = up4();
      cmpEl.style.setProperty("--ac", S[up4()][0]);
      cmpEl.classList.toggle("mine", mine);
      if (!cmpLoc) heading(CMP_BASE[up4()] + ROT[you || "S"]);
      else cmpA = null;
      cmpText();
    } else { cmpA = null; cmpLastK = ""; clearTimeout(cmpT); }

    // start flow (tano, option A): just Online and Local; each row shows its rule on the right (TEAMS / FFA).
    // Clicking a row picks it and opens its Teams / Free for all; picking a rule keeps it open; clicking the row again closes it
    const rowFfa = { local: !!localSt.ffa, online: online() ? !!st.ffa : ffaPref };
    // at an online table, only the host can change the rules, and only in the lobby (tano); everyone else just sees them
    const hostRules = !!(online() && host && !started);
    panel.querySelectorAll(".f4-wopt:not(.f4-cw)").forEach((b) => {
      const k = b.dataset.w;
      b.hidden = k === "local" && !!online();   // at an online table (made or joined): only Online shows, until you leave (tano)
      b.setAttribute("aria-pressed", String(k === where));
      b.setAttribute("aria-expanded", String(openW === k && !(k === "online" && online() && !hostRules)));
      b.querySelector(".f4-chev").style.visibility = k === "online" && online() && !hostRules ? "hidden" : "";
      const unpicked = k === "online" ? !online() && !rulePicked : !localPicked;
      b.querySelector(".f4-rv .v").textContent = unpicked ? "Pick one" : rowFfa[k] ? "FFA" : "Teams";
      b.classList.toggle("f4-need", needFlash === k && unpicked);
    });
    // rules toggle: the local game's rules, or (online) what the next created game uses; hidden inside an online game.
    // Locked (greyed) once the first move is made, until the game ends or New game (same as White / Black in 2 player)
    const ruleFfa = where === "local" || online() ? !!st.ffa : ffaPref;
    const ruleLock = where === "local" && st.history.length > 0 && !st.over;
    panel.querySelectorAll(".f4-sub:not(.f4-csub)").forEach((d) => { d.hidden = d.dataset.for !== where || openW !== where || (!!online() && !hostRules); });
    const noPick = { online: !online() && !rulePicked, local: !localPicked };
    panel.querySelectorAll(".f4-ropt:not(.f4-copt)").forEach((b) => { b.setAttribute("aria-pressed", String(!noPick[b.closest("[data-for]").dataset.for] && (b.dataset.r === "ffa") === ruleFfa)); b.disabled = ruleLock; });
    panel.querySelectorAll(".f4-sub:not([hidden]):not(.f4-csub)").forEach((d) => {
      const os = d.querySelectorAll(".f4-ropt"), f = os[0], l = os[os.length - 1];
      d.style.setProperty("--bt", (f.offsetTop + f.offsetHeight / 2) + "px");
      d.style.setProperty("--bb", (d.clientHeight - l.offsetTop - l.offsetHeight / 2) + "px");
      stems(d, os);
    });
    // invite link
    invEl.hidden = !(online() && host && you && !full());   // the host only (the role passes on if they leave), once they've picked a color, while a seat is free
    if (online() && lnkEl.value !== inviteUrl()) lnkEl.value = inviteUrl();   // a real text field: drag to select any part, scroll to see it all
    // seats
    const showSeats = where !== "local" && gid;   // local has no seat rows: the band shows turns and times (tano)
    seatsEl.hidden = !showSeats;
    drawBase();
    const sw = (k) => {
      const out = st.out && st.out[k] ? " out" : "", label = `role="img" aria-label="${S[k][1]}${isBot(k) ? (ally(k) ? " Friendly" : " Bogey") : ""}${out ? ", out" : ""}"`;
      return isBot(k) ? `<svg class="sw tri${ally(k) ? " ally" : ""}${out}" viewBox="0 0 14 16" style="color:${S[k][0]}" ${label}><polygon points="${ally(k) ? "1.2,2.2 12,8 1.2,13.8" : "0,0 14,8 0,16"}"/></svg>` : `<i class="sw${out}" style="background:${S[k][0]}" ${label}></i>`;
    };
    const dot = (on) => `<b class="td"${on ? ' aria-label="To move"' : ""}></b>`;
    // online: one row per seat (take a seat, you, away)
    if (showSeats) seatsEl.innerHTML = R.SEATS.map((k) => {
      const up = !st.over && k === up4() && (where === "local" || (started && !counting()));
      const gone = st.out && st.out[k];
      let right = "";
      const items = [];   // what this row's ⋯ menu offers (tano 12-26: seat actions live in the menu)
      if (gone) right = `<span class="st">${OUT_WORD[gone] || "Out"}</span>`;
      else if (where === "online") {
        const t = seats[k] || {}, mid = started && !st.over;
        const bots = R.SEATS.filter((x) => seats[x] && seats[x].bot).length;
        const addBogey = host && DESKTOP.matches && bots < BOGEY_MAX && !st.over;
        const mark = !started ? (t.ready ? "Ready" : full() ? "Not ready" : "") : st.over ? (t.rematch ? "Rematch" : "") : "";
        if (!t.taken) {   // free color: newcomers get a button; anyone seated (or hosting) uses the menu
          if (!you) right = `<button class="btn" type="button" data-seat="${k}"><span class="t">${mid ? "Take over" : "Take seat"}</span></button>`;
          else { right = `<span class="st">Open</span>`; if (!started) items.push(`<button type="button" data-seat="${k}">Switch</button>`); }
          if (addBogey) items.push(`<button type="button" data-bot="${k}">Add Bogey</button>`);
        }
        else if (t.bot) {
          if (!started && !you) right = `<button class="btn" type="button" data-seat="${k}"><span class="t">Take seat</span></button>`;
          if (!gone) right = `<span class="st">${LEVEL_NAMES[t.level] || ""}</span>` + right;
          if (!started && host) items.push(`<button type="button" data-relevel="${k}">Change difficulty</button>`, `<button type="button" data-bot="${k}" data-on="0">Remove Bogey</button>`);
        }
        else if (k === you) right = `<span class="st you">You${mark ? " · " + mark : ""}</span>`;
        else {
          const word = t.left ? "Left" : !t.online ? "Away" : mark || (mid && clk ? "" : "Taken");   // never blank before the game: newcomers need to see the color is taken (tano); mid-game with a clock, the time says it
          right = word ? `<span class="st">${word}</span>` : "";

          if (mid && t.canOpen) { right += `<button class="btn" type="button" data-open="${k}"><span class="t">Open seat</span></button>`; if (addBogey) items.push(`<button type="button" data-bot="${k}">Add Bogey</button>`); }   // host only
          // vote to kick: any seated player, on anyone still in the game, once per player per game, one vote at a time.
          // no draw offers while a Bogey is still playing
          if (mid && you && !counting() && !kick) {
            if (!(st.out && st.out[you]) && !spared.includes("draw:" + you) && !R.SEATS.some((x) => seats[x] && seats[x].bot && !(st.out && st.out[x]))) items.push(`<button type="button" data-draw>Offer draw</button>`);
            if (!spared.includes(k)) items.push(`<button type="button" data-kick="${k}">Vote to kick</button>`);
          }
        }
      }
      // host, lobby: ⋯ → Swap seat lists the other players inside this row; one tap trades colors (in Teams, teams too) (tano 12-26)
      if (where === "online" && host && !started && seats[k] && seats[k].taken) {
        if (taken().length > 1) items.push(`<button type="button" data-swap="${k}">Swap seat</button>`);
        if (k !== you && !seats[k].bot) items.push(`<button type="button" data-boot="${k}">Kick</button>`);
      }
      let drawer = items.join("");
      if (swapPick === k && kMenu === k) drawer = `<span class="h">Swap with</span>` + taken().filter((x) => x !== k).map((x) => `<button type="button" class="w" data-with="${x}">${sw(x)}<span class="${isBot(x) ? "bg" : ""}">${st.ffa || isBot(x) ? NAME(x) : x === you ? "You" : TEAM_NAME(R.TEAM[x])}</span></button>`).join("");
      if (items.length) right += `<button class="f4-km" type="button" data-kmenu="${k}" aria-label="More" aria-expanded="${kMenu === k}">${DOTS}</button>${kMenu === k ? `<div class="f4-kmenu">${drawer}</div>` : ""}`;
      // swatch, team (teams only), status, then the pink turn dot on the far right
      const crown = where === "online" && !started && k === hostSeat ? `<svg class="f4-crown" viewBox="0 0 14 11" role="img" aria-label="Host"><path d="M0 2.5L3.6 5.4L7 0L10.4 5.4L14 2.5L12.6 11H1.4Z" fill="currentColor"/></svg>` : "";
      const time = !(where === "online" && clk && started) ? "" : isBot(k) ? "" : `<span class="clk" data-clk="${k}"></span>`;   // a Bogey has no clock, so nothing in its row (tano 12-26)
      return `<div class="f4-seat${up ? " up" : ""}${gone ? " gone" : ""}">${sw(k)}<span class="who"><span class="nm${isBot(k) ? " bg" : ""}">${isBot(k) || st.ffa ? NAME(k) : TEAM_NAME(R.TEAM[k])}</span>${crown}</span>${time}${right}${dot(up)}</div>`;
    }).join("");
    tickClocks();
    // clock picker: before creating a table (your pick) and in the lobby (host picks, everyone else sees it)
    const localPick = where === "local" && localPicked && !st.history.length && !st.over;
    const showClk = localPick || (where === "online" && (!gid || (!started && !!seats && Object.keys(seats).length > 0)));
    clockEl.hidden = !showClk;
    if (showClk) {
      const cur = localPick ? tcLocal : gid ? tc || "off" : tcPref, can = localPick || !gid || (host && !started);
      const cw = clockEl.querySelector(".f4-cw"), sub = clockEl.querySelector(".f4-csub");
      cw.querySelector(".v").textContent = CLOCK_NAME(cur);
      cw.querySelector(".f4-chev").style.visibility = can ? "" : "hidden";
      cw.setAttribute("aria-expanded", String(can && clkOpen));
      cw.disabled = !can;
      sub.hidden = !(can && clkOpen);
      sub.querySelectorAll("[data-tc]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tc === cur)));
      if (!sub.hidden) { const os = sub.querySelectorAll(".f4-copt"), f = os[0], l = os[os.length - 1];
        sub.style.setProperty("--bt", (f.offsetTop + f.offsetHeight / 2) + "px"); sub.style.setProperty("--bb", (sub.clientHeight - l.offsetTop - l.offsetHeight / 2) + "px"); stems(sub, os); centreCaps(os); }
    }
    drawLevel();
    nudge(!!(where === "online" && gid && !started && you && full() && seats[you] && !seats[you].ready
      && !R.SEATS.some((k) => isBot(k) && !seats[k].picked)));   // not while a Bogey still needs a difficulty (tano 12-26)
    // activity: who joined, left or is ready (online only), newest first
    const WORD = { join: "joined", left: "left the table", gone: "dropped out, color is free", opened: "seat opened by the host", takeover: "took over", switch: "switched color", ready: "is ready", unready: "isn't ready", ffa: "switched to free for all", swapped: "traded colors (host)", teams: "switched to teams", kicked: "was kicked", clock: "changed the clock (host)", lobby: "took the table back to the lobby", bot: "is now a Bogey", botout: "Bogey removed" };
    feedEl.innerHTML = online() ? feed.slice().reverse().map((x) => `<span>${chip(x.s)} ${WORD[x.e] || ""}</span>`).join("") : "";
    // buttons
    const loc = where === "local";
    btn("ready").hidden = !(online() && you && !started && full());
    btn("ready").querySelector(".t").textContent = you && seats[you] && seats[you].ready ? "Not ready" : "Ready";
    btn("rematch").querySelector(".t").textContent = you && seats[you] && seats[you].rematch ? "Cancel rematch" : "Rematch";
    btn("create").hidden = !(where === "online" && !gid);
    btn("rejoin").hidden = !(where === "online" && !gid);
    btn("rejoin").disabled = !(pref.game && lastLive);   // greyed unless there's a game to go back to (tano)
    btn("new").hidden = !loc;
    btn("new").disabled = !st.history.length;   // nothing to restart before the first move (tano): it only redrew the callsigns
    btn("undo").hidden = !loc;
    btn("undo").disabled = !st.history.length;
    btn("rematch").hidden = !(online() && you && st.over);
    // local clock: Pause / Resume next to Resign (tano); the board is frozen while paused
    btn("pause").hidden = !(loc && localClk && localClk.at && !st.over);
    { const pb = btn("pause"), pz = !!(localClk && localClk.paused), k = pz ? "r" : "p";
      if (pb.dataset.ic !== k) { pb.dataset.ic = k; pb.querySelector(".t").innerHTML = pz ? PLAY_ICON : PAUSE_ICON; pb.setAttribute("aria-label", pz ? "Resume clock" : "Pause clock"); pb.title = pz ? "Resume" : "Pause"; } }
    btn("resign").hidden = !(loc || (online() && you && started && !st.over && !counting() && !(st.out && st.out[you])));
    btn("resign").disabled = !!st.over || (loc && !st.history.length);
    // everyone who's a person is out and only Bogeys play on: watch them, or end it here (tano 12-28)
    btn("end").hidden = !(online() && you && started && !st.over && st.out && st.out[you] && !R.SEATS.some((k) => seats[k] && seats[k].taken && !seats[k].bot && !seats[k].left && !st.out[k]));
    btn("leave").hidden = !online();
    // captured, per team
    const showGame = loc || gid;
    capsEl.hidden = !showGame || !st.history.some((x) => x.cap);   // nothing captured yet: no bare color squares
    if (!capsEl.hidden) {
      // just the points each side has taken, all on one line: a team's two swatches (free for all: the player's one) and +N (tano 12-28)
      const groups = st.ffa ? R.SEATS.map((k) => [k]) : [["S", "N"], ["W", "E"]];
      capsEl.innerHTML = groups.map((g) => {
        const n = st.history.reduce((t, x) => t + (x.cap && g.includes(x.seat) ? VAL[x.cap.t] : 0), 0);
        return `<span class="pts"><span class="sws">${g.map(chip).join("")}</span>+${n}</span>`;
      }).join("");
    }
    // moves, one row per round (S W N E)
    mv.hidden = !showGame;
    let mh = "", row = [];
    st.history.forEach((x, i) => {
      row.push(`<span${rv === i + 1 ? ' class="cur"' : ""} style="color:${ink(S[x.seat][0])}">${x.resign ? (x.kick ? "Kicked" : "Resigns") : R.san(x)}</span>`);
      if (row.length === 4 || i === st.history.length - 1) { mh += `<span class="n">${Math.floor(i / 4) + 1}.</span>${row.join("")}${"<span></span>".repeat(4 - row.length)}`; row = []; }
    });
    movesEl.innerHTML = mh;
    const cur = movesEl.querySelector(".cur");
    movesEl.scrollTop = cur ? cur.offsetTop - movesEl.offsetTop - movesEl.clientHeight / 2 : movesEl.scrollHeight;
  }

  // ── moves list dropdown (shares the 2 player setting) ──
  let mvOpen = false;
  try { mvOpen = localStorage.getItem("tanomate-moves") === "open"; } catch (e) {}
  const showMv = () => { mv.classList.toggle("open", mvOpen); mvTog.setAttribute("aria-expanded", String(mvOpen)); mvTog.setAttribute("aria-label", mvOpen ? "Hide moves" : "Show moves"); };
  mvTog.addEventListener("click", () => { mvOpen = !mvOpen; try { localStorage.setItem("tanomate-moves", mvOpen ? "open" : "closed"); } catch (e) {} showMv(); });
  showMv();

  // tab title: "● Your move" while it's your turn and you're on another tab, back to the page's own title otherwise
  let wasMine = false, baseTitle = null;
  function showTitle() {
    const want = wasMine && document.hidden;
    if (want && baseTitle === null) { baseTitle = document.title; document.title = "● Your move · " + baseTitle; }
    else if (!want) restoreTitle();
  }
  function restoreTitle() { if (baseTitle !== null) { document.title = baseTitle; baseTitle = null; } }
  // local: after a move, wait a beat, fade the board out, turn it to the next player while hidden, fade back in
  function turnTo(seat) {
    clearTimeout(flipT);
    flipT = setTimeout(() => {
      if (view === seat) return;
      box.classList.add("f4-instant", "f4-swap");
      flipT = setTimeout(() => {
        view = seat; draw();
        requestAnimationFrame(() => { box.classList.remove("f4-swap"); flipT = setTimeout(() => box.classList.remove("f4-instant"), 200); });
      }, 170);
    }, Math.min(o.flipMs, 450));
  }

  // ── errors ──
  let errT = null;
  function err(m, stay) { errEl.textContent = m || ""; clearTimeout(errT); if (m && !stay) errT = setTimeout(() => { errEl.textContent = ""; }, 4000); }

  // ── board clicks ──
  boardEl.addEventListener("click", (e) => {
    if (rv !== null && !st.over) { step(Infinity); return; }   // looking back: a tap on the board returns to the game, it never moves a piece
    // paused: the first tap only resumes, so nobody moves by accident (tano)
    if (where === "local" && localClk && localClk.at && localClk.paused && !st.over) { localClk.paused = false; localClk.at = Date.now(); saveLocal(); draw(); return; }
    const sq = e.target.closest(".f4-sq");
    if (!sq || !canMove()) return;
    const r = +sq.dataset.r, c = +sq.dataset.c;
    const m = targets.find((x) => x.to[0] === r && x.to[1] === c);
    if (m) {
      sel = null; targets = [];
      if (where === "local") {
        const mover = st.turn;
        st = localSt = R.move(st, m); localTick(mover); saveLocal(); draw();
        turnTo(st.turn);
      } else {
        st = R.move(st, m); holdFor(null); gameEnd(false); draw();   // show it right away; the server answer replaces it
        send("move", { from: m.from, to: m.to });
      }
      return;
    }
    if (where === "local" && !localPicked) { needFlash = "local"; openW = "local"; draw(); return; }   // pick the rules first
    const p = st.board[r][c];
    const mine = where === "local" ? st.turn : you;
    if (p && p.s === mine && !(sel && sel[0] === r && sel[1] === c)) { sel = [r, c]; targets = R.legal(st, r, c); }
    else { sel = null; targets = []; }
    draw();
  });

  // ── online ──
  // invite link: goes through /play on the chess server so message apps show a chess preview (image + "4 player chess" text),
  // then on to this page with #4p=<id>. Off tanodsgn.com (tests), it carries this page's address so people land back here
  const inviteUrl = () => (o.playBase || o.base)
    ? `${o.playBase || o.base}/play?t=${gid}${/(^|\.)tanodsgn\.com$/.test(location.hostname) ? "" : "&to=" + encodeURIComponent(location.origin + location.pathname)}`
    : `${location.origin}${location.pathname}#4p=${gid}`;
  function apply(m, fromSend) {
    if (!fromSend && ver && m.v < ver) return;   // an older poll answer that arrived late: keep the newer state
    const firstLoad = ver === 0;   // opening a table that already finished: no win / loss animation, just the result
    ver = m.v; pv = m.pv || ""; call = m.call || null; you = m.you; seats = m.seats; host = !!m.host; started = !!m.started; first = m.first || "S"; feed = m.log || [];
    startAt = m.startIn ? Date.now() + m.startIn : 0;
    banned = !!m.banned; creator = !!m.creator; hostSeat = m.hostSeat || null;
    if (!host || started || (swapPick && !(m.seats[swapPick] && m.seats[swapPick].taken))) swapPick = null;
    kick = m.kick || null; kickEnd = kick ? Date.now() + kick.left : 0; spared = m.spared || [];
    tblTheme = THEME_KEYS.includes(m.theme) ? m.theme : "standard";
    level = LEVEL_NAMES[m.level] ? m.level : "veteran";
    tc = m.tc || "off"; clk = m.clock || null; clkAt = Date.now() + Math.max(m.startIn || 0, (clk && clk.wait) || 0);   // the mover's time starts after the countdown
    if (m.kickRes) { kickRes = m.kickRes; kickResEnd = Date.now() + m.kickRes.left; }
    if (kick) kMenu = null;
    const before = st.history.length, wasFirst = st.history.length ? null : st.turn;
    st = replay(m.moves, m.over, m.ffa, first);
    if (st.history.length !== before || wasFirst !== st.turn) { sel = null; targets = []; }
    { const lm = st.history[st.history.length - 1];
      if (!firstLoad && !st.over && st.history.length === before + 1 && lm.from && curs[lm.seat] && !matchMedia("(prefers-reduced-motion: reduce)").matches) holdFor(lm.seat);
      else if (st.over || st.history.length !== before) holdFor(null); }
    gameEnd(firstLoad);
    draw();
    drawKick();
    if (startAt) countdown();
    if (!startAt || st.history.length) scrambled = false;
    else if (!scrambled && !firstLoad) { scrambled = true; scramble(); }   // once per start
    kickedOut();
  }
  // kicked: once everyone has seen the KICKED card, you're taken off the table and this link won't let you back in (tano)
  function kickedOut() {
    if (!banned || !gid || (kickRes && Date.now() < kickResEnd)) return;
    banned = false; kickedFrom = gid; leave(true); err("You were kicked from that table.", true);
  }
  // vote to kick card. Only rebuilt when something on it changes, so the time bar runs smoothly (one CSS animation)
  function drawKick() {
    clearTimeout(kickT);
    const now = Date.now();
    const res = !kick && kickRes && now < kickResEnd && kickRes.r !== "drawn" ? kickRes : null;   // an accepted draw goes straight to the game over card
    peekEl.hidden = true;
    if (online() && !kick && !res && st.over && started && you) return drawOver(now);
    if (!online() || (!kick && !res)) { kickEl.hidden = true; kickKey = ""; return; }
    if ((kick || res).draw) return drawOffer(res);
    const t = kick ? kick.t : res.t;
    const me = you || (banned ? t : null);   // the kicked player has no seat any more, but the card still speaks to them
    const key = kick ? `v${t}${kick.n}${kick.voted}${me}${pal()}` : `r${t}${res.r}${me}${pal()}`;
    kickEl.hidden = false;
    if (key !== kickKey) {
      kickKey = key;
      const sq = `<i class="sq" style="background:${res && res.r === "kicked" ? DEAD[theme()] : C()[t][0]}" role="img" aria-label="${C()[t][1]}"></i>`;
      const who = `<div class="row name">${sq}<span class="t">${t === me ? "You" : st.ffa ? NAME(t) : TEAM_NAME(R.TEAM[t])}</span></div>`;
      const need = (kick || res).need || 3, n = kick ? kick.n : res.r === "kicked" ? need : res.n || 0;
      const tally = `<span class="tally${res && res.r !== "kicked" ? " off" : ""}" role="img" aria-label="${n} of ${need} voted to kick">${Array.from({ length: need }, (_, i) => i).map((i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span>`;
      if (res) kcEl.innerHTML = res.r === "kicked" ? `<div class="row lab hit"><span class="t">Kicked</span>${tally}</div>${who}` : `<div class="row lab"><span class="t">Vote failed</span>${tally}</div>${who}`;
      else {
        // the player being voted on watches with no buttons; votes are anonymous (only the count shows)
        const voted = kick.voted;
        const btns = !you || me === t ? "" : `<div class="row btns"><button type="button" data-vote="yes" class="${voted ? "on" : ""}" ${voted ? "disabled" : ""}><span class="t">Kick</span></button><button type="button" data-vote="no" ${voted ? "disabled" : ""}><span class="t">Keep</span></button></div>`;
        const total = 20000, gone = Math.max(0, total - (kickEnd - now));
        kcEl.innerHTML = `<div class="row lab"><span class="t">Vote to kick</span>${tally}</div>${who}${btns}<div class="bar"><i style="--dur:${total}ms;--delay:-${gone}ms"></i></div>`;
      }
    }
    // when time is up or the result card is done, check the server and take the card down
    const until = kick ? kickEnd : kickResEnd;
    kickT = setTimeout(() => { if (kick) { kick = null; poll(); } drawKick(); draw(); kickedOut(); }, Math.max(50, until - now + 60));
  }
  // draw offer: the kick card's look. Only the players being asked get buttons
  function drawOffer(res) {
    const v = kick || res, by = v.draw, need = v.need, n = kick ? kick.n : res.n || 0;
    const key = `d${by}${n}${kick ? kick.voted : res.r}${you}${pal()}`;
    kickEl.hidden = false;
    if (key !== kickKey) {
      kickKey = key;
      const tally = `<span class="tally${res ? " off" : ""}" role="img" aria-label="${n} of ${need} accepted">${Array.from({ length: need }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</span>`;
      const who = `<div class="row name"><i class="sq" style="background:${C()[by][0]}" role="img" aria-label="${C()[by][1]}"></i><span class="t">${by === you ? "You" : NAME(by)}</span></div>`;
      if (res) kcEl.innerHTML = `<div class="row lab"><span class="t">Draw declined</span>${tally}</div>${who}`;
      else {
        const btns = !kick.ask ? "" : `<div class="row btns"><button type="button" data-vote="yes" class="${kick.voted ? "on" : ""}" ${kick.voted ? "disabled" : ""}><span class="t">Accept</span></button><button type="button" data-vote="no" ${kick.voted ? "disabled" : ""}><span class="t">Decline</span></button></div>`;
        const total = 20000, gone = Math.max(0, total - (kickEnd - Date.now()));
        kcEl.innerHTML = `<div class="row lab"><span class="t">Draw offer</span>${tally}</div>${who}${btns}<div class="bar"><i style="--dur:${total}ms;--delay:-${gone}ms"></i></div>`;
      }
    }
    kickT = setTimeout(() => { if (kick) { kick = null; poll(); } drawKick(); draw(); }, Math.max(50, (kick ? kickEnd : kickResEnd) - Date.now() + 60));
  }
  // game over card (tano): who won, live rematch tally, Rematch (grey) beside Back to lobby (host) or View board (everyone else, same as the x), no fill. Same look as the kick card
  function drawOver(now) {
    clearTimeout(goT);
    const okey = gid + ":" + st.history.length + ":" + first;
    if (now < winUntil) { kickEl.hidden = true; kickKey = ""; goT = setTimeout(drawKick, winUntil - now + 30); return; }   // let the ending play out first
    if (goClosed === okey) { kickEl.hidden = true; kickKey = ""; peekEl.hidden = false; return; }
    const here = taken(), n = here.filter((s) => seats[s].rematch).length, tot = here.length, mine = !!(seats[you] && seats[you].rematch);
    const key = `o${okey}${n}${tot}${mine}${host}${pal()}`;
    kickEl.hidden = false;
    if (key === kickKey) return;
    kickKey = key;
    const ov = st.over, side = mySide();
    const sq = (s) => `<i class="sq" style="background:${C()[s][0]}" role="img" aria-label="${C()[s][1]}"></i>`;
    let sqs = "", name = "";
    if (ov.result === "stalemate" || ov.result === "draw") { name = ov.why === "ended" ? "No winner" : "Draw"; }
    else if (ov.result === "ffa") { sqs = sq(ov.winner); name = you === ov.winner ? "You win" : `${NAME(ov.winner)} wins`; }
    else {
      const winTeam = ov.winners ? R.TEAM[ov.winners[0]] : 1 - R.TEAM[ov.loser];
      sqs = R.SEATS.filter((s) => R.TEAM[s] === winTeam).map(sq).join("");
      name = side ? "Your team wins" : `${TEAM_NAME(winTeam)} wins`;
    }
    const tally = `<span class="tally four" role="img" aria-label="${n} of ${tot} want a rematch">${[0, 1, 2, 3].map((i) => `<i class="${i < n ? "on" : i < tot ? "" : "gone"}"></i>`).join("")}</span>`;
    const ok = tot === 4;
    kcEl.innerHTML = `<div class="row lab"><span class="t">Game over</span><button type="button" class="x" data-go="close" aria-label="Close"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 1l8 8M9 1L1 9" fill="none" stroke="currentColor" stroke-width="1.3"/></svg></button></div>`
      + `<div class="row name${side ? " win" : ""}">${sqs}<span class="t">${name}</span></div>`
      + `<div class="row sub open"><span class="t">Rematch ${n}/${tot}${ok ? "" : " · seat open"}</span>${tally}</div>`
      + `<div class="row btns"><button type="button" class="fill" data-go="rematch" ${ok ? "" : "disabled"}><span class="t">${mine ? "Cancel" : "Rematch"}</span></button>`
      + `<button type="button" data-go="${host ? "lobby" : "close"}"><span class="t">${host ? "Back to lobby" : "View board"}</span></button>` + `</div>`;
  }
  // 3, 2, 1: redraw the status every quarter second until the game starts
  function countdown() {
    clearTimeout(tickT); if (!alive || !startAt) return;
    if (Date.now() >= startAt) { startAt = 0; draw(); return; }
    mainEl.textContent = `Starting in ${Math.ceil((startAt - Date.now()) / 1000)}`;   // just the number; the board doesn't change
    tickT = setTimeout(countdown, 250);
  }
  const counting = () => startAt && Date.now() < startAt;
  // the moment a game ends: the last move finishes first (a Bogey flies its piece in), then the steps above, one after another
  function gameEnd(firstLoad) {
    const key = st.over ? gid + ":" + st.history.length + ":" + first : null;
    if (st.over && key === seenOver) return;
    seenOver = key; winSqs = []; loseSq = ""; landAt = loseEnd = fadeEnd = glitchEnd = passEnd = winUntil = 0;
    if (!st.over || firstLoad) return;
    const ov = st.over, lh = st.history[st.history.length - 1], calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ws = winSeats();
    const king = (s) => { const k = s && R.kingOf(st, s); return k ? k + "" : ""; };
    winSqs = ws.map(king).filter(Boolean);
    loseSq = !st.ffa && ws.length ? king(ov.loser) : "";
    landAt = Date.now() + (calm || !lh || !lh.from ? 0 : (curs[lh.seat] ? FLY_MS : 0) + (lh.cap ? o.killMs + 40 : 0));
    loseEnd = landAt + (loseSq ? LOSE_BLINK_MS * LOSE_BLINKS : 0);
    fadeEnd = loseEnd + (!st.ffa && ws.length && !calm ? FADE_MS : 0);
    glitchEnd = fadeEnd + (winSqs.length ? o.winMs * o.winTimes + 60 : 0);
    const pass = !calm && Object.keys(curs).some((k) => ws.includes(k));
    passEnd = glitchEnd + (pass ? PASS_MS : 0);
    winUntil = pass ? passEnd + 400 : glitchEnd + OVER_PAUSE_MS;
    const at = (t, f) => setTimeout(() => { if (alive && seenOver === key) { draw(); if (f) f(); } }, Math.max(0, t - Date.now()) + 10);
    at(landAt); at(loseEnd); at(glitchEnd, pass ? victoryPass : null); if (pass) at(passEnd);
    at(fadeEnd, () => {
      boardEl.querySelectorAll(".f4-fade").forEach((e) => e.remove());
      if (mySide() && o.dot) { o.dot.classList.remove("win-glitch"); void o.dot.offsetWidth; o.dot.classList.add("win-glitch"); setTimeout(() => o.dot.classList.remove("win-glitch"), o.winMs * o.winTimes + 100); }
    });
  }
  // true = you're on the winning side, false = losing side, null = draw / watching / same device
  function mySide() {
    if (!st.over || !online() || !you) return null;
    const ov = st.over;
    if (ov.result === "stalemate" || ov.result === "draw") return null;
    if (ov.result === "ffa") return you === ov.winner;
    const winTeam = ov.winners ? R.TEAM[ov.winners[0]] : 1 - R.TEAM[ov.loser];
    return R.TEAM[you] === winTeam;
  }
  async function poll() {
    clearTimeout(pollT);
    if (!alive || !gid) return;
    const id = gid;
    try {
      const r = await fetch(`${API}?id=${id}&token=${token}&v=${ver}&pv=${pv}`, { cache: "no-store" });
      const j = await r.json();
      if (!alive || id !== gid) return;
      if (r.status === 404) { err(j.error); leave(true); return; }
      if (r.ok && !j.same) apply(j);
    } catch (e) {}
    if (alive && id === gid) pollT = setTimeout(poll, sockOpen() ? POLL_LIVE_MS : document.hidden ? POLL_HIDDEN_MS : POLL_MS);
  }
  const onVis = () => { showTitle(); if (!document.hidden && gid) { poll(); if (liveApi && !sock) connect(); } else if (!document.hidden && where === "online") checkLast(); };   // phones drop sockets in the background
  document.addEventListener("visibilitychange", onVis);
  // a tap anywhere outside an open row menu closes it (composedPath: the panel may sit in a shadow root)
  const outside = (e) => { if (kMenu && !e.composedPath().some((n) => n.classList && (n.classList.contains("f4-kmenu") || n.classList.contains("f4-km")))) { kMenu = null; draw(); } };
  const onEsc = (e) => {
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && canReview() && showing() && !e.target.closest?.("input, textarea, select, [contenteditable]")) { step(e.key === "ArrowLeft" ? -1 : 1); e.preventDefault(); return; } if (e.key === "Escape" && (kMenu || levelPick)) { kMenu = levelPick = null; draw(); } };
  document.addEventListener("click", outside);
  document.addEventListener("keydown", onEsc);
  // resync: forget what we think we know and load the whole table again (a full answer, never "same")
  function resync() { ver = 0; pv = ""; poll(); }
  async function send(a, body) {
    // a move is shown before the server answers; if anything stops it from going through, reload the real state, or the
    // board would keep showing the next player's turn until a refresh (tano's test: "it was my move but it showed the next player's")
    // the difficulty card can show up (over the socket) before the answer to "Add Bogey" is in: a quick pick waits for it, or that Bogey never takes off
    if (a === "level") for (let i = 0; busy && i < 80; i++) await new Promise((r) => setTimeout(r, 60));
    if (busy) { if (a === "move") { err("Too fast, try again."); resync(); } return; }
    busy = true;
    try {
      const r = await fetch(`${API}?a=${a}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: gid, token, ...body }) });
      const j = await r.json();
      if (r.ok) apply(j, true); else { err(j.error || "Something went wrong."); resync(); }
    } catch (e) { err("Couldn't reach the game server."); resync(); }
    busy = false;
  }
  const newToken = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now() + String(Math.random()).slice(2)).replace(/-/g, "");
  async function create(ffa) {
    try {
      const tok = newToken();   // the creator's token = the table's host
      const r = await fetch(`${API}?a=create`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ffa, tc: tcPref, theme: themePref, token: tok }) });
      const j = await r.json();
      if (j.id) { try { localStorage.setItem("tanomate-4p-token-" + j.id, tok); } catch (e) {} join(j.id); return true; }
      err(j.error || "Couldn't create a game.");
    } catch (e) { err("Couldn't reach the game server."); }
    return false;
  }
  // "Chess vs Bogeys" in the Bogey box: a new Teams table with a Bogey in each open seat. You still tap Ready, so there is
  // time to change a difficulty or the clock first
  let matching = false;
  async function match() {
    try { sessionStorage.removeItem("tano-bogeys-match"); } catch (e) {}
    if (matching) return;
    matching = true;
    const until = async (ok) => { for (let i = 0; i < 100 && alive && !ok(); i++) await new Promise((r) => setTimeout(r, 60)); return alive && ok(); };
    if (where === "local") saveLocal();
    if (gid) leave(false);
    where = "online"; rulePicked = true; ffaPref = false;
    if (await create(false) && await until(() => host && you && !busy)) {
      const id = gid;
      for (let i = 0; i < BOGEY_MAX; i++) {
        if (!await until(() => !busy) || gid !== id) break;
        const k = nextSeat(); if (!k) break;
        await send("bot", { seat: k, on: true });
        if (gid === id && seats[k] && seats[k].bot) await send("level", { seat: k, level: "veteran" });
      }
    }
    matching = false;
  }
  function join(id) {
    if (id === kickedFrom) { err("You were kicked from that table.", true); return; }
    gid = id; where = "online"; pref.game = id; lastLive = false; pref.left = false; savePref();
    const k = "tanomate-4p-token-" + id;
    try { token = localStorage.getItem(k); } catch (e) {}
    if (!token) {
      token = newToken();
      try { localStorage.setItem(k, token); } catch (e) {}
    }
    err("");
    kick = kickRes = null; kMenu = levelPick = null;
    banned = false; creator = false;
    you = null; call = null; seats = {}; ver = 0; pv = ""; host = false; started = false; startAt = 0; feed = []; seenOver = null; st = R.initial(ffaPref); sel = null; targets = [];
    draw(); poll(); connect();
  }
  function leave(gone) {
    clearTimeout(pollT); closeSock();
    if (gone) pref.game = null;
    pref.left = true;   // you left: Online shows Create game + Rejoin last game, it doesn't drop you back in
    gid = null; you = null; seats = {}; ver = 0; pv = ""; host = false; started = false; startAt = 0; feed = []; seenOver = null; st = R.initial(ffaPref); sel = null; targets = [];
    clearTimeout(tickT);
    kick = kickRes = null; kMenu = levelPick = null; drawKick();
    savePref(); draw(); checkLast();
  }
  function setWhere(w) {
    if (w === where && (w === "local" || gid || !pref.game || pref.left)) { draw(); return; }
    where = w; sel = null; targets = [];
    if (w === "local") {
      clearTimeout(pollT); closeSock(); gid = null;
      // one Teams / Free for all choice for both tabs: an unstarted local game follows it, a game in progress sets it
      if (!localSt.history.length && !!localSt.ffa !== ffaPref) { localSt = R.initial(ffaPref); localCall = R.drawCalls(); localClk = freshClk(); saveLocal(); }
      else ffaPref = !!localSt.ffa;
      st = localSt; view = st.turn; savePref(); draw();
    }
    else { savePref(); if (pref.game && !pref.left) join(pref.game); else { st = R.initial(ffaPref); draw(); checkLast(); } }   // preview board in the rules picked
  }

  // ── buttons ──
  panel.addEventListener("click", async (e) => {
    const stp = e.target.closest("[data-step]");
    if (stp) { if (!stp.disabled) step(stp.dataset.step === "end" ? Infinity : +stp.dataset.step); return; }
    if (e.target.closest(".f4-i")) { toggleRules(); return; }
    const rl = e.target.closest("[data-relevel]");
    if (rl) { kMenu = null; levelPick = rl.dataset.relevel; draw(); return; }
    const bt = e.target.closest("[data-bot]");
    if (bt) { kMenu = null; levelPick = bt.dataset.on !== "0" ? bt.dataset.bot : null; send("bot", { seat: bt.dataset.bot, on: bt.dataset.on !== "0" }); return; }
    if (e.target.closest(".f4-cw")) { if (!e.target.closest(".f4-cw").disabled) { clkOpen = !clkOpen; draw(); } return; }
    const w = e.target.closest(".f4-wopt:not(.f4-cw)");
    if (w) { const k = w.dataset.w; openW = (k === where && openW === k) ? null : k; setWhere(k); return; }
    const rb = e.target.closest(".f4-ropt:not(.f4-copt)");
    if (rb) {
      if (rb.disabled) return;   // locked mid-game
      // tapping the picked option again un-picks it (before a game starts): Pick one again, pieces grey (tano)
      if (!online() && rb.getAttribute("aria-pressed") === "true") {
        if (rb.closest('[data-for="online"]')) rulePicked = false; else localPicked = false;
        sel = null; targets = []; draw(); return;
      }
      if (online()) { if (host && !started && (rb.dataset.r === "ffa") !== !!st.ffa) send("rules", { ffa: rb.dataset.r === "ffa" }); return; }   // host, lobby: everyone's board and seats switch
      ffaPref = rb.dataset.r === "ffa"; if (rb.closest('[data-for="online"]')) rulePicked = true; else localPicked = true; needFlash = false; savePref();
      if (where === "local" && !!st.ffa !== ffaPref) { st = localSt = R.initial(ffaPref); localCall = R.drawCalls(); localClk = freshClk(); sel = null; targets = []; view = "S"; saveLocal(); }   // switching rules starts a fresh game
      else if (where === "online" && !gid) st = R.initial(ffaPref);   // online, before a game exists: the preview board follows the pick
      draw(); return;
    }
    const tb = e.target.closest("[data-tc]");
    if (tb) {
      const k = tb.dataset.tc;
      clkOpen = false;   // a pick folds the clock menu shut (tano)
      if (where === "local") { if (!st.history.length) { tcLocal = k; pref.tcLocal = k; savePref(); localClk = freshClk(); saveLocal(); draw(); } }
      else if (!gid) { tcPref = k; pref.tc = k; savePref(); draw(); }
      else if (host && !started && k !== tc) send("clock", { tc: k });
      draw(); return;
    }
    const seat = e.target.closest("[data-seat]");
    if (seat) { kMenu = null; send("claim", { seat: seat.dataset.seat }); return; }
    const sw2 = e.target.closest("[data-swap]");
    if (sw2) { swapPick = sw2.dataset.swap; draw(); return; }
    const sw3 = e.target.closest("[data-with]");
    if (sw3) { const a2 = swapPick; swapPick = kMenu = null; if (a2) send("swap", { a: a2, b: sw3.dataset.with }); return; }
    const bo = e.target.closest("[data-boot]");
    if (bo) { kMenu = null; send("boot", { seat: bo.dataset.boot }); return; }
    const km = e.target.closest("[data-kmenu]");
    if (km) { swapPick = null; kMenu = kMenu === km.dataset.kmenu ? null : km.dataset.kmenu; draw(); return; }
    const kk = e.target.closest("[data-kick]");
    if (kk) { kMenu = null; send("kick", { seat: kk.dataset.kick }); return; }
    if (e.target.closest("[data-draw]")) { kMenu = null; send("draw", {}); return; }
    if (kMenu) { kMenu = null; draw(); }
    const op = e.target.closest("[data-open]");
    if (op) { send("open", { seat: op.dataset.open }); return; }
    const b = e.target.closest("[data-act]");
    if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === "new") { st = localSt = R.initial(ffaPref); localCall = R.drawCalls(); localClk = freshClk(); sel = null; targets = []; view = "S"; saveLocal(); draw(); }
    if (a === "undo") { const h = st.history[st.history.length - 1]; if (!h) return; st = localSt = h.prev; if (!st.history.length) localClk = freshClk(); else if (localClk) { localClk.at = Date.now(); localClk.paused = false; } sel = null; targets = []; view = st.turn; saveLocal(); draw(); }
    if (a === "pause" && where === "local" && localClk && localClk.at && !st.over) {
      const now = Date.now();
      if (localClk.paused) { localClk.paused = false; localClk.at = now; }
      else { localClk.left[st.turn] = Math.max(0, localClk.left[st.turn] - (now - localClk.at)); localClk.at = now; localClk.paused = true; sel = null; targets = []; }
      saveLocal(); draw(); return;
    }
    if (a === "resign") {
      if (where === "local") {
        const was = st.turn;
        st = localSt = R.resign(st, st.turn); if (localClk && localClk.at) { localClk.at = Date.now(); localClk.paused = false; } sel = null; targets = []; saveLocal(); draw();
        if (st.turn !== was) turnTo(st.turn);
      }
      else send("resign", {});
    }
    if (a === "end") send("end", {});
    if (a === "rematch") send("rematch", { on: !(you && seats[you] && seats[you].rematch) });
    if (a === "ready") send("ready", { on: !(you && seats[you] && seats[you].ready) });
    if (a === "leave") { if (you) await send("leave", {}); leave(false); }
    if (a === "rejoin" && pref.game) join(pref.game);
    if (a === "create") {
      b.disabled = true;
      if (!rulePicked) openW = "online";
      await create(rulePicked ? ffaPref : true);
      b.disabled = false;
    }
    if (a === "copy") {
      const u = inviteUrl(), t = b.querySelector(".t");
      try {
        if (navigator.share && matchMedia(`(max-width: ${o.phoneMax}px)`).matches) await navigator.share({ title: "TANOMATE 4 Player", text: "Play 4 player chess with me", url: u });
        else { await navigator.clipboard.writeText(u); t.textContent = "Copied"; setTimeout(() => { t.textContent = "Copy invite"; }, 1600); }
      } catch (e2) {}
    }
  });

  kickEl.addEventListener("click", (e) => {
    const g = e.target.closest("[data-go]");
    if (g && !g.disabled) {
      const k = g.dataset.go;
      if (k === "rematch") send("rematch", { on: !(you && seats[you] && seats[you].rematch) });
      if (k === "close") { goClosed = gid + ":" + st.history.length + ":" + first; drawKick(); draw(); }
      if (k === "lobby") send("lobby", {});
      return;
    }
    const v = e.target.closest("[data-vote]"); if (!v || v.disabled) return;
    send("vote", { on: v.dataset.vote === "yes" });
  });

  peekEl.addEventListener("click", () => { goClosed = null; rv = null; draw(); drawKick(); });
  // theme follows the site toggle (the main game flips the .light class on .wrap)
  const themeObs = new MutationObserver(() => { draw(); drawKick(); });
  themeObs.observe(wrap, { attributes: true, attributeFilter: ["class"] });

  // Rejoin last game: only while that table still exists (it closes after a stretch with nobody there) and someone is
  // still at it. A table you made and left before anyone sat down has nothing to go back to (tano)
  async function checkLast() {
    const id = pref.game;
    if (!id || gid) return;
    try {
      const r = await fetch(`${API}?id=${id}&token=x&v=0`, { cache: "no-store" });
      const m = r.ok ? await r.json() : null;
      if (gid || pref.game !== id) return;
      if (r.status === 404) { pref.game = null; savePref(); }
      lastLive = !!(m && m.seats && Object.values(m.seats).some((x) => x.taken && !x.bot));
      draw();
    } catch (e) {}
  }
  let wantMatch = false; try { wantMatch = !!sessionStorage.getItem("tano-bogeys-match"); } catch (e) {}
  if (o.invite) join(o.invite);
  else if (wantMatch) { where = "online"; st = R.initial(false); draw(); match(); }
  else if (where === "online" && pref.game && !pref.left) join(pref.game);
  else { if (where === "online") st = R.initial(ffaPref); draw(); checkLast(); }   // online preview board; the saved local game stays under Local

  return {
    join, match,
    destroy() {
      alive = false; clearTimeout(pollT); closeSock(); clearTimeout(clkT); clearTimeout(cmpT); clearTimeout(flipT); clearTimeout(errT); clearTimeout(tickT); clearTimeout(kickT);
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("click", outside); document.removeEventListener("keydown", onEsc); document.removeEventListener("mousemove", onMove); document.removeEventListener("mouseout", onOut); window.removeEventListener("tano-vector", placeTag); nudge(false);
      themeObs.disconnect(); fitObs.disconnect(); window.removeEventListener("resize", fit); zoomEl.remove(); tellBox(null); o.boardCol.parentElement.style.gridTemplateColumns = o.boardCol.parentElement.style.marginRight = o.panel.style.justifySelf = o.panel.style.width = o.boardCol.parentElement.style.columnGap = ""; restoreTitle();
      box.remove(); panel.remove(); mv.remove(); style.remove();
    },
  };
}
