/*  TANOMATE: a chess bot that plays like tano.  Easter egg for tanodsgn.com
 *
 *  Loaded by embed.js when a page has <div data-tano-chess></div>.
 *  Everything runs in the visitor's browser: chess.js for the rules, Stockfish (WASM) as the engine,
 *  and tano-book.json for tano's openings, habits, and mistake rate. No server, no API costs.
 *
 *  To retrain on new games: see chess-tools/README.md (one command, then upload tano-book.json).
 */
import { Chess } from "./chess.js";

// ── Design settings: edit these ─────────────────────────────────────────────
const NAME = "TANOMATE";
const PINK = "#E68DF9";               // emphasis color (dot, highlights, move hints)
const PINK_DARK = "#a24db5";          // dot flicker color on hover
// The site's web font first, so every visitor (and your own Mac, even with Monument installed locally) gets the same metrics.
const BRAND_FONT = '"Monument Grotesk Variable", "Monument Grotesk", "ABC Monument Grotesk", "Helvetica Neue", Helvetica, Arial, sans-serif';
const MONO_FONT = BRAND_FONT;          // labels, status, ratings
// The TANOMATE title uses exactly the TanoLLM title's font, size and dot nudge, so the two match everywhere.
const TITLE_FONT = '"Monument Grotesk Mono", "ABC Monument Grotesk Mono", "Monument Grotesk Mono Variable", "Monument Grotesk", "Monument Grotesk Variable", "ABC Monument Grotesk", "Helvetica Neue", Helvetica, Arial, sans-serif';
const NUM_FONT = '"ocr-a-std", "OCR A Std", "OCR-A", "OCR A", monospace'; // ratings + move list
const FONT_CSS = "https://use.typekit.net/xnk0one.css"; // tano's Adobe Fonts kit (has OCR-A)
const TITLE_SIZE = "1.1rem";          // TANOMATE title + buttons, same as the TanoLLM title
const BODY_SIZE = "1.1rem";           // body text, matches the site
const SMALL_SIZE = "0.85rem";
// 2 Player chess clock (tano 2026-12-19): minutes each + seconds added per move; starts when the first move is played
const DUO_CLOCKS = ["5+3", "10+5", "15+10", "off"];
const DUO_TC_MS = { "5+3": [300000, 3000], "10+5": [600000, 5000], "15+10": [900000, 10000] };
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
const DUO_CLOCK_KEY = "tanomate-duo-clock";
const DUO_CLOCK_NAME = { "5+3": "Blitz 5+3", "10+5": "Rapid 10+5", "15+10": "Classic 15+10", off: "No clock" };   // tano picked option C: same menu as 4 Player's Online / Local
const HEADER_SIZE = "1.6rem";         // header line under TANOMATE, same size as the TanoLLM greeting
const BOARD_MAX = "min(680px, calc(100vh - 3rem))"; // biggest the board gets on desktop (also never taller than the window)
const BOARD4_MAX = "min(1000px, calc(100vh - 2rem))"; // 4 Player: 14 squares wide, so it can grow bigger (tano: was hard to see)
const PANEL_MAX = "380px";            // widest the text panel gets beside the board
const TWO_COLUMN_AT = 760;            // container width (px) where the panel moves beside the board
const RADIUS = "0";                   // corners on buttons and board

// Buttons, styled like the site's grey buttons.
const BTN_BG = "#767776";             // site button grey (All Projects, 3D & Motion)
const BTN_FG = "#ffffff";
const BTN_SIZE = "1rem";              // button text size; button height follows it
const BTN_PAD = ".7em 1em";           // space around the button text (top/bottom, left/right), scales with BTN_SIZE

// Pink dot next to TANOMATE: moves it up (positive) or down (negative), same values as the TanoLLM title.
const TITLE_DOT_NUDGE = 2.5;          // same as TanoLLM
const MOBILE_TITLE_DOT_NUDGE = 0.5;   // same as TanoLLM

// Board colors per theme. Pieces: --pl light body, --pk dark body, --ps outline, --pd black-piece details.
const BOARD = {
  // dark squares are the site background, so the board melts into the page and flips with the toggle
  // dark theme = palette B "gunmetal + bone" (2026-11-29): muted bone white, gunmetal black with a violet tinge (T2), faintly cool board
  dark:  { light: "#25272a", dark: "#191919", hatch: "#202224",   // hatch: desktop halftone lines on the dark squares (kept darker than the light squares so they still read black)
           white: { pl: "#c4bfb3", pk: "#0e0e0e", ps: "#0e0e0e", pd: "#0e0e0e", kc: "#c4bfb3" },
           black: { pl: "#0e0e0e", pk: "#4f4757", ps: "#0e0e0e", pd: "#0e0e0e", kc: "#4f4757", kcs: "#0e0e0e", pkPhone: "#564a5c" } },   // pkPhone: phones use the pinker T3 tint   // kcs: black king cross gets a dark outline
  light: { light: "#ececec", dark: "#D9D9D9", hatch: "#c4c4c4",
           white: { pl: "#ffffff", pk: "#191919", ps: "#191919", pd: "#191919", kc: "#191919" },
           black: { pl: "#191919", pk: "#191919", ps: "#191919", pd: "#ececec", pxfill: "#4a4a4a", kc: "#191919" } },  // pxfill: phone pixel pieces get a grey fill so the outline reads
};

// ── Bot settings ────────────────────────────────────────────────────────────
const BOOK_PLIES = 20;                // play from tano's opening memory for the first 10 moves each
const DEPTH = 9;                      // engine depth (desktop)
const DEPTH_MOBILE = 8;               // engine depth (phones)
const PIXEL_PIECES_BELOW = 768;
const HATCH_DRIFT_S = 0.6;              // seconds for the board's halftone lines to drift one line over (bigger = slower)
const PIXEL_PIECES_ON_PHONES = false; // false = phones use tano's handmade pieces too. set true to bring the pixel pieces back on phones
const TACTICAL_ON_PHONES = true;     // tactical board on phones too (halftone, grid, reticles, eval bar). set false to revert phones to the plain board
const HATCH_TILE = 6 * Math.SQRT2;    // one hatch period, keeps the drift seamless
// shown when a visitor beats the bot: a button that emails Chris
const WIN_EMAIL = "cdegaetadesign@gmail.com";
const WIN_LINE = "You beat Chris. Go ahead, tell him. He hates that.";
// ── trash talk ── one line is picked at random from a group when that moment happens. {piece} = the piece's name.
const QUIPS = {
  hang:    ["Thanks for the free {piece}. \u{1F639}", "Chris doesn't miss those. He misses everything else.", "Free real estate.",
            "Blud is trolling \u{1F480}", "Did you mean to leave your {piece} there? \u{1F480}", "Thanks buddy.", "Wait, which one of us is the bot?", "Even Stockfish looked away. \u{1F62D}",
            "Quick reCAPTCHA before your next move. Select all squares with a blunder.",
            "Sonion \u{1F62D}\u{1F62D}", "\"insert Patrick drooling gif\"", "Thought process? \u{1F914}", "yikes..."],
  queen:   ["Your queen has left the chat. \u{1F940}", "Rest in peace, your queen. \u{1F940}", "That was your queen, by the way. \u{1F480}"],
  youTook: ["Okay, you earned that one. Chris is calling it a sacrifice.", "Nice take. He'll be thinking about that one."],
  blunder: ["That one's a blunder. Very on brand. \u{1FAE0}", "Chris would like that one back.",
            "598 games and he still hasn't learned to stop doing that."],
  kingWalk:["{san}. Fully intentional. The king wanted fresh air.", "{san}. Calculated. Don't ask by what."],
  castle:  ["King tucked away. Rare moment of responsibility."],
  gambit:  ["A pawn, on the house. It's a trap. Probably. \u{1F440}"],
  undo:    ["That's your one undo. Make it count.", "Undo spent. No more safety net.", "One take-back. Chris is keeping receipts."],
  youBlundered: ["???", "Thanks buddy.", "Wait, which one of us is the bot?", "Even Stockfish looked away. \u{1F62D}",
            "Quick reCAPTCHA before your next move. Select all squares with a blunder.",
            "Sonion \u{1F62D}\u{1F62D}", "\"insert Patrick drooling gif\"", "Thought process? \u{1F914}", "yikes..."],
  rookPawn: ["Bro what?", "Bro what? \u{1F62D}", "Rook pawn? Chris has questions.", "Bro is trolling \u{1F480}", "What the helly"],
  check:   ["It's only a matter of time..."],
  // real stats from tano's games. "quiet" lines show now and then when nothing else is happening, each once per game
  quiet:   ["Half of Chris's moves match Stockfish's top pick. The other half are why you're still in this.",
            "Chris plays his cleanest chess in the endgame. Don't let it get there."],
  e4:      ["Chris opens 1.e4 in 80% of his games. Predictable? Maybe. Effective? Also maybe."],
  crushing: ["Gng it's over. The resign button is right there.", "We both know how this ends g.",
            "Bro is playing for a stalemate miracle. \u{1F480}", "It's resign time \u{1F63D}"],   // Tano is way ahead, once per game
  losing:  ["Chris resigns 73% of his lost games. He'd rather not watch."],   // losing, near the endgame
  youResign: ["Respect. Tano does it all the time.", "Respect. Chris resigns 73% of his losses, so he gets it.",
            "Smart. Chris was about to start talking.", "Folded. Chris is screenshotting this. \u{1F639}"],
  // openings
  danish:  ["The Danish. Chris is giving away pawns on purpose this time."],
  englund: ["The Englund Gambit. Chris knows exactly what he's doing. Allegedly."],
  kid:     ["King's Indian. Chris plays this against 1.d4 almost every time. Hope you prepped."],
  seenIt:  ["Chris has been in this exact position {n} times."],   // real count from his games
  outOfBook: ["Out of book. It's all vibes from here."],
  gambitTaken: ["Gambit accepted. Chris has seen this go both ways."],
  mated:   ["Checkmate. He's going to be insufferable about this.", "gg ez \u{1F639}", "Beaten by a 929. \u{1F62D}",
            "That's mate. Your undo can't save you now.",
            "Checkmate. He'd like you to know he wasn't even trying.", "Unlucky. Rematch?"],
};
const QUIP_CHANCE = { youTook: 0.6, castle: 0.5, gambit: 0.7, quiet: 0.15, e4: 0.5, seenIt: 0.3, outOfBook: 0.6 };
const RESIGN_STAT = /73%/;     // the resign stat is said at most once per game   // groups not listed always show
const PIECE_NAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
// small solid piece icons for the captured-material rows under the board (same set as the site nav knight).
// bishop here is the slim-stem small-size cut (16-24px); the open-bracket bishop is for 32px and up
const CAP_VB = "60 30 960 1020";
// captured-row spacing: each icon is cropped to its own ink (x, width on the 1020 artboard) so there is no dead space,
// and a repeat of the same piece only shows CAP_STEP of its width before the next one stacks on top (smaller = tighter)
const CAP_INK = { p: [116.8, 846], n: [83.2, 880], b: [116.8, 846], r: [103.8, 872], q: [60, 960], k: [100, 880] };
const CAP_STEP = { p: 0.52, n: 0.6, b: 0.6, r: 0.66, q: 0.6, k: 0.6 };
const CAP_H = 20;        // icon height in px
const CAP_GAP = 4;       // px between different piece types
const EVAL_CAPTION_SIZE = "0.62rem";   // the tiny "show / hide eval bar" caption under the board
const EVAL_DEFAULT_ON = false;   // eval bar starts hidden; a visitor's choice is remembered in their browser
const MODES = [["bot", "Tano", "Play the bot built from Chris's games."], ["duo", "2 Player", "Two people, one board. It flips each turn."],
  ["four", "4 Player", "Two teams of two, on one device or online.", "New"]];   // MODE dropdown panels: [key, name, one line]; add future modes here
const DUO_FLIP_MS = 600;               // 2 Player: board turns to the side to move this long after each move
const MV_TOG = 12;
const PAUSE_ICON = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><rect x="2" y="1" width="3" height="10" fill="currentColor"/><rect x="7" y="1" width="3" height="10" fill="currentColor"/></svg>';
const PLAY_ICON = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M3 1 L11 6 L3 11 Z" fill="currentColor"/></svg>';
const MV_SQ = 12;                      // px, the square Moves arrow button (arrow drawn on the same 12px grid)                     // px, the arrow inside the Mode bar
const EVAL_ICON = 10;                  // px, the +/- eval toggle (about cap height)
const CAP_PIECES = {"p": "M884.4,998.3L887.4,997.8L890.4,997.2L893.4,996.5L896.3,995.7L899.1,994.7L901.9,993.7L904.6,992.6L907.3,991.3L909.8,990L912.3,988.5L914.8,986.9L917.1,985.2L919.4,983.4L921.5,981.5L923.6,979.5L925.5,977.3L927.3,975L929,972.6L930.5,970L931.7,967.6L959.8,905.5L960.3,904.4L960.8,903.1L961.3,901.9L961.7,900.6L962,899.3L962.3,897.9L962.6,896.6L962.8,895.3L963,893.9L963.1,892.6L963.2,891.2L963.2,889.9L963.2,888.5L963.1,887.2L963,885.8L962.8,884.5L962.6,883.1L962.3,881.8L962,880.5L961.7,879.2L961.3,877.9L960.8,876.6L960.3,875.3L959.8,874.2L935.9,821.4L144.1,821.4L120.2,874.2L119.7,875.3L119.2,876.6L118.7,877.9L118.3,879.2L118,880.5L117.7,881.8L117.4,883.1L117.2,884.5L117,885.8L116.9,887.2L116.8,888.5L116.8,889.9L116.8,891.2L116.9,892.6L117,893.9L117.2,895.3L117.4,896.6L117.7,897.9L118,899.3L118.3,900.6L118.7,901.9L119.2,903.1L119.7,904.4L120.2,905.5L148.3,967.6L149.5,970L151,972.6L152.7,975L154.5,977.3L156.4,979.5L158.5,981.5L160.6,983.4L162.9,985.2L165.2,986.9L167.7,988.5L170.2,990L172.7,991.3L175.4,992.6L178.1,993.7L180.9,994.7L183.7,995.7L186.6,996.5L189.6,997.2L192.6,997.8L195.6,998.3L198.7,998.7L201.8,999L205,999.2L207.1,999.2L207.1,1029.6L247.5,1050L832.5,1050L872.9,1029.6L872.9,999.2L875,999.2L878.2,999L881.3,998.7ZM698.3,663.7L907,670.6L933.8,670.6L742.5,327.1L740.8,324.3L738.9,321.4L736.8,318.7L734.6,316L732.3,313.4L729.8,311L727.2,308.6L724.5,306.4L721.7,304.2L718.8,302.2L715.7,300.3L712.6,298.4L709.5,296.7L706.2,295.1L702.8,293.6L699.4,292.3L695.9,291L692.3,289.8L688.7,288.8L685,287.9L681.3,287L677.5,286.4L673.6,285.8L669.8,285.3L648.3,283.2L639.3,282.3L630.3,281.5L621.3,280.8L612.3,280.1L603.3,279.6L594.3,279.1L585.2,278.7L576.2,278.3L567.1,278.1L558.1,277.9L549.1,277.8L540,277.7L531,277.8L521.9,277.9L512.9,278.1L503.8,278.3L494.8,278.7L485.8,279.1L476.7,279.6L467.7,280.1L458.7,280.8L449.7,281.5L440.7,282.3L431.7,283.2L410.2,285.3L406.4,285.8L402.6,286.4L398.8,287L395,287.9L391.3,288.8L387.7,289.8L384.1,291L380.6,292.3L377.2,293.6L373.8,295.1L370.6,296.7L367.4,298.4L364.3,300.3L361.3,302.2L358.3,304.2L355.5,306.4L352.8,308.6L350.2,311L347.8,313.4L345.4,316L343.2,318.7L341.1,321.4L339.2,324.3L337.5,327.1L145.7,671.4L381.7,663.7L390.5,663.5L319.1,765.4L761,765.4L689.6,663.5Z", "n": "M119.7,871.9L119.2,873.1L118.7,874.4L118.3,875.7L118,877L117.7,878.3L117.4,879.7L117.2,881L117,882.4L116.9,883.7L116.8,885.1L116.8,886.4L116.8,887.8L116.9,889.1L117,890.5L117.2,891.8L117.4,893.2L117.7,894.5L118,895.8L118.3,897.1L118.7,898.4L119.2,899.7L119.7,900.9L120.2,902.1L148.3,964.2L149.5,966.6L151,969.1L152.7,971.5L154.5,973.8L156.4,976L158.5,978.1L160.6,980L162.9,981.8L165.2,983.5L167.7,985L170.2,986.5L172.7,987.9L175.4,989.1L178.1,990.2L180.9,991.3L183.7,992.2L186.6,993L189.6,993.8L192.6,994.4L195.6,994.9L198.7,995.3L201.8,995.6L205,995.7L207.1,995.8L207.1,1029.6L247.5,1050L832.5,1050L872.9,1029.6L872.9,995.8L875,995.7L878.2,995.6L881.3,995.3L884.4,994.9L887.4,994.4L890.4,993.8L893.4,993L896.3,992.2L899.1,991.3L901.9,990.2L904.6,989.1L907.3,987.9L909.8,986.5L912.3,985L914.8,983.5L917.1,981.8L919.4,980L921.5,978.1L923.6,976L925.5,973.8L927.3,971.5L929,969.1L930.5,966.6L931.7,964.2L959.8,902.1L960.3,900.9L960.8,899.7L961.3,898.4L961.7,897.1L962,895.8L962.3,894.5L962.6,893.2L962.8,891.8L963,890.5L963.1,889.1L963.2,887.8L963.2,886.4L963.2,885.1L963.1,883.7L963,882.4L962.8,881L962.6,879.7L962.3,878.3L962,877L961.7,875.7L961.3,874.4L960.8,873.1L960.3,871.9L959.8,870.8L934.8,815.5L145.2,815.5L120.2,870.8ZM841.9,508L839.6,479.1L837.5,453.3L835.7,431L834.3,412.7L833.1,399.1L832.8,394.6L935.7,289.2L935.7,87.2L918.6,87.2L914.1,87.2L906.9,87.2L897.3,87.2L885.6,87.2L871.9,87.2L840.2,87.2L822.5,87.2L804.1,87.2L785.1,87.2L765.9,87.2L746.6,87.2L727.7,87.2L709.2,87.2L691.6,87.2L675,87.2L634.5,87.2L624.9,87.2L617.7,87.2L613.2,87.2L609.6,87.2L452.9,127.6L288.4,280.8L137.6,317.2L87.5,403L86.1,406.6L85.1,409.7L84.3,412.8L83.7,415.9L83.4,419L83.2,422.1L83.2,425.2L83.5,428.3L83.9,431.4L84.6,434.4L85.4,437.3L86.4,440.2L87.6,443.1L89,445.8L90.5,448.5L92.2,451.1L94,453.6L96,456L98.2,458.3L100.5,460.4L102.9,462.5L105.5,464.4L108.2,466.2L110.8,467.8L221.5,529.5L562,462.9L570,504.1L302.4,556.5L346.3,622.1L427,597.6L333.4,759.5L862.2,759.5L861.7,753L858.8,717L855.9,680.5L852.9,643.9L850,607.9L847.2,572.9L844.5,539.4ZM554.9,192.3L555.9,193.3L556.7,194.3L557.4,195.4L558,196.6L558.4,197.9L558.6,199.3L558.6,200.6L558.5,201.9L558.1,203.3L512.7,343.5L512.2,344.8L511.6,346L510.7,347.1L509.8,348L508.7,348.8L507.5,349.5L506.3,350L504.9,350.3L503.6,350.5L502.2,350.4L500.9,350.2L386.7,323.2L385.4,322.8L384.2,322.2L383.1,321.5L382.1,320.6L381.2,319.6L380.4,318.5L379.8,317.3L379.4,316L379.1,314.7L379,313.4L379.1,312.1L379.4,310.7L379.8,309.5L380.4,308.3L381.2,307.2L382.1,306.2L500.6,192.9L501.6,192.1L502.6,191.4L503.8,190.9L505,190.5L506.2,190.3L507.5,190.2L507.6,190.2L508,190.2L508.6,190.2L509.4,190.2L510.4,190.2L511.6,190.2L513,190.2L514.5,190.2L516.1,190.2L517.9,190.2L519.8,190.2L521.8,190.2L523.9,190.2L526.1,190.2L528.3,190.2L530.6,190.2L532.9,190.2L535.2,190.2L537.5,190.2L539.8,190.2L542.1,190.2L544.3,190.2L546.5,190.2L548.6,190.2L548.6,190.2L550,190.3L551.3,190.5L552.6,191L553.8,191.6Z", "b": "M119.7,875.3L119.2,876.6L118.7,877.9L118.3,879.2L118,880.5L117.7,881.8L117.4,883.1L117.2,884.5L117,885.8L116.9,887.2L116.8,888.5L116.8,889.9L116.8,891.2L116.9,892.6L117,893.9L117.2,895.3L117.4,896.6L117.7,897.9L118,899.3L118.3,900.6L118.7,901.9L119.2,903.1L119.7,904.4L120.2,905.5L148.3,967.6L149.5,970L151,972.6L152.7,975L154.5,977.3L156.4,979.5L158.5,981.5L160.6,983.4L162.9,985.2L165.2,986.9L167.7,988.5L170.2,990L172.7,991.3L175.4,992.6L178.1,993.7L180.9,994.7L183.7,995.7L186.6,996.5L189.6,997.2L192.6,997.8L195.6,998.3L198.7,998.7L201.8,999L205,999.2L207.1,999.2L207.1,1029.6L247.5,1050L832.5,1050L872.9,1029.6L872.9,999.2L875,999.2L878.2,999L881.3,998.7L884.4,998.3L887.4,997.8L890.4,997.2L893.4,996.5L896.3,995.7L899.1,994.7L901.9,993.7L904.6,992.6L907.3,991.3L909.8,990L912.3,988.5L914.8,986.9L917.1,985.2L919.4,983.4L921.5,981.5L923.6,979.5L925.5,977.3L927.3,975L929,972.6L930.5,970L931.7,967.6L959.8,905.5L960.3,904.4L960.8,903.1L961.3,901.9L961.7,900.6L962,899.3L962.3,897.9L962.6,896.6L962.8,895.3L963,893.9L963.1,892.6L963.2,891.2L963.2,889.9L963.2,888.5L963.1,887.2L963,885.8L962.8,884.5L962.6,883.1L962.3,881.8L962,880.5L961.7,879.2L961.3,877.9L960.8,876.6L960.3,875.3L959.8,874.2L938.4,826.9L141.6,826.9L120.2,874.2ZM625.6,604.9L625.6,457.6L633.7,455.9L642.8,453.9L651.7,451.7L660.5,449.2L669.1,446.6L677.7,443.9L686.1,440.9L694.3,437.7L702.4,434.4L710.4,430.9L718.2,427.3L725.7,423.5L733.1,419.5L740.4,415.3L747.4,411L754.2,406.6L760.7,402L767.1,397.2L773.2,392.3L779.1,387.3L784.7,382.1L790.1,376.8L795.3,371.4L800.1,365.8L804.7,360.1L809,354.3L813.1,348.4L816.8,342.4L820.2,336.3L823.4,330.1L826.2,323.9L828.7,317.5L830.9,311.1L832.8,304.6L834.3,298L835.5,291.5L836.3,284.8L836.9,278.2L837,271.8L837,271.4L836.9,264.9L836.3,258.3L835.5,251.7L834.3,245.1L832.8,238.5L830.9,232.1L828.7,225.6L826.2,219.3L823.4,213L820.2,206.8L816.8,200.7L813.1,194.7L809,188.8L804.7,183L800.1,177.3L795.3,171.8L790.1,166.3L784.7,161L779.1,155.8L773.2,150.8L767.1,145.9L760.7,141.2L754.2,136.6L747.4,132.1L740.4,127.8L733.1,123.6L725.7,119.7L718.2,115.8L710.4,112.2L702.4,108.7L694.3,105.4L686.1,102.2L677.7,99.3L669.1,96.5L660.5,93.9L651.7,91.5L642.8,89.2L633.7,87.2L624.6,85.3L615.5,83.7L606.2,82.2L596.9,80.9L587.5,79.8L578,78.9L568.6,78.2L559.1,77.7L549.5,77.4L540,77.3L530.5,77.4L520.9,77.7L511.4,78.2L502,78.9L492.5,79.8L483.1,80.9L473.8,82.2L464.5,83.7L455.4,85.3L446.3,87.2L437.2,89.2L428.3,91.5L419.5,93.9L410.9,96.5L402.3,99.3L393.9,102.2L385.7,105.4L377.6,108.7L369.6,112.2L361.8,115.8L354.3,119.7L346.9,123.6L339.6,127.8L332.6,132.1L325.8,136.6L319.3,141.2L312.9,145.9L306.8,150.8L300.9,155.8L295.3,161L289.9,166.3L284.7,171.8L279.9,177.3L275.3,183L271,188.8L266.9,194.7L263.2,200.7L259.8,206.8L256.6,213L253.8,219.3L251.3,225.6L249.1,232.1L247.2,238.5L245.7,245.1L244.5,251.7L243.7,258.3L243.1,264.9L243,271.6L243.1,278.2L243.7,284.8L244.5,291.5L245.7,298L247.2,304.6L249.1,311.1L251.3,317.5L253.8,323.9L256.6,330.1L259.8,336.3L263.2,342.4L266.9,348.4L271,354.3L275.3,360.1L279.9,365.8L284.7,371.4L289.9,376.8L295.3,382.1L300.9,387.3L306.8,392.3L312.9,397.2L319.3,402L325.8,406.6L332.6,411L339.6,415.3L346.9,419.5L354.3,423.5L361.8,427.3L369.6,430.9L377.6,434.4L385.7,437.7L393.9,440.9L402.3,443.9L410.9,446.6L419.5,449.2L428.3,451.7L437.2,453.9L446.3,455.9L454.4,457.6L454.4,604.9L408.9,611.3L310.8,770.9L769.2,770.9L671.1,611.3ZM572,303.6L572,393.9L508,393.9L508,303.6L370,303.6L370,239.6L508,239.6L508,158.9L572,158.9L572,239.6L710,239.6L710,303.6Z", "r": "M103.8,263.5L103.8,299L976.2,299L976.2,285.8L821.2,202.1L259.8,202.1ZM909.8,990L912.3,988.5L914.8,986.9L917.1,985.2L919.4,983.4L921.5,981.5L923.6,979.5L925.5,977.3L927.3,975L929,972.6L930.5,970L931.7,967.6L959.8,905.5L960.3,904.4L960.8,903.1L961.3,901.9L961.7,900.6L962,899.3L962.3,897.9L962.6,896.6L962.8,895.3L963,893.9L963.1,892.6L963.2,891.2L963.2,889.9L963.2,888.5L963.1,887.2L963,885.8L962.8,884.5L962.6,883.1L962.3,881.8L962,880.5L961.7,879.2L961.3,877.9L960.8,876.6L960.3,875.3L959.8,874.2L943,837L137,837L120.2,874.2L119.7,875.3L119.2,876.6L118.7,877.9L118.3,879.2L118,880.5L117.7,881.8L117.4,883.1L117.2,884.5L117,885.8L116.9,887.2L116.8,888.5L116.8,889.9L116.8,891.2L116.9,892.6L117,893.9L117.2,895.3L117.4,896.6L117.7,897.9L118,899.3L118.3,900.6L118.7,901.9L119.2,903.1L119.7,904.4L120.2,905.5L148.3,967.6L149.5,970L151,972.6L152.7,975L154.5,977.3L156.4,979.5L158.5,981.5L160.6,983.4L162.9,985.2L165.2,986.9L167.7,988.5L170.2,990L172.7,991.3L175.4,992.6L178.1,993.7L180.9,994.7L183.7,995.7L186.6,996.5L189.6,997.2L192.6,997.8L195.6,998.3L198.7,998.7L201.8,999L205,999.2L207.1,999.2L207.1,1029.6L247.5,1050L832.5,1050L872.9,1029.6L872.9,999.2L875,999.2L878.2,999L881.3,998.7L884.4,998.3L887.4,997.8L890.4,997.2L893.4,996.5L896.3,995.7L899.1,994.7L901.9,993.7L904.6,992.6L907.3,991.3ZM866.3,666L880.2,664.5L894,662.9L906.7,661.3L921.3,661.3L921.3,371L158.7,371L158.7,659.5L186.1,662.9L199.9,664.5L213.9,666L228.1,667.5L242.4,669L256.8,670.4L271.4,671.8L280.1,672.5L280.1,781L799.9,781L799.9,672.5L809.1,671.7L823.6,670.4L838,669L852.2,667.5ZM400,454L680,454L680,526L400,526Z", "q": "M725,708.4L725,604.6L677.3,604.6L677.3,495.4L736.4,495.4L736.4,313.8L773.5,292.7L773.5,241.5L778.1,241.3L796.9,240.1L815.1,238.8L832.8,237.4L849.8,236L866.2,234.5L882,232.9L897.1,231.2L911.5,229.5L925.2,227.6L938.1,225.8L950.3,223.8L961.7,221.8L972.3,219.7L982.1,217.5L991.1,215.2L999.4,212.9L1006.8,210.4L1013.5,207.8L1019.5,204.8L1020,204.5L1020,155.5L1012.3,149.7L1002.1,143.1L990.2,136.4L976.6,129.4L961.3,122.3L944.4,115L925.9,107.8L906,100.5L884.6,93.3L861.8,86.3L837.7,79.6L812.4,73.1L785.9,67L758.2,61.3L729.6,56.2L700,51.6L669.5,47.7L638.2,44.6L606.1,42.2L602.3,42.1L602.2,40.3L477.7,40.3L477.7,42.1L473.9,42.2L441.8,44.6L410.5,47.7L380,51.6L350.4,56.2L321.7,61.3L294.1,67L267.6,73.1L242.3,79.6L218.2,86.3L195.4,93.3L174,100.5L154,107.8L135.6,115L118.7,122.3L103.4,129.4L89.8,136.4L77.9,143.1L67.7,149.7L60,155.5L60,204.5L60.5,204.8L66.5,207.8L73.2,210.4L80.6,212.9L88.8,215.2L97.8,217.5L107.7,219.7L118.3,221.8L129.7,223.8L141.9,225.8L154.8,227.6L168.5,229.5L182.9,231.2L198,232.9L213.7,234.5L230.2,236L247.2,237.4L264.9,238.8L283.1,240.1L301.9,241.3L306.4,241.5L306.4,298L343.6,314.7L343.6,495.4L402.7,495.4L402.7,604.6L355,604.6L355,708.4L363.2,708.4L320.5,778L759.5,778L716.8,708.4ZM612,430L612,250L668,250L668,430ZM568,250L568,430L512,430L512,250ZM412,430L412,250L468,250L468,430ZM919.4,983.4L921.5,981.5L923.6,979.5L925.5,977.3L927.3,975L929,972.6L930.5,970L931.7,967.6L959.8,905.5L960.3,904.4L960.8,903.1L961.3,901.9L961.7,900.6L962,899.3L962.3,897.9L962.6,896.6L962.8,895.3L963,893.9L963.1,892.6L963.2,891.2L963.2,889.9L963.2,888.5L963.1,887.2L963,885.8L962.8,884.5L962.6,883.1L962.3,881.8L962,880.5L961.7,879.2L961.3,877.9L960.8,876.6L960.3,875.3L959.8,874.2L941.6,834L138.4,834L120.2,874.2L119.7,875.3L119.2,876.6L118.7,877.9L118.3,879.2L118,880.5L117.7,881.8L117.4,883.1L117.2,884.5L117,885.8L116.9,887.2L116.8,888.5L116.8,889.9L116.8,891.2L116.9,892.6L117,893.9L117.2,895.3L117.4,896.6L117.7,897.9L118,899.3L118.3,900.6L118.7,901.9L119.2,903.1L119.7,904.4L120.2,905.5L148.3,967.6L149.5,970L151,972.6L152.7,975L154.5,977.3L156.4,979.5L158.5,981.5L160.6,983.4L162.9,985.2L165.2,986.9L167.7,988.5L170.2,990L172.7,991.3L175.4,992.6L178.1,993.7L180.9,994.7L183.7,995.7L186.6,996.5L189.6,997.2L192.6,997.8L195.6,998.3L198.7,998.7L201.8,999L205,999.2L207.1,999.2L207.1,1029.6L247.5,1050L832.5,1050L872.9,1029.6L872.9,999.2L875,999.2L878.2,999L881.3,998.7L884.4,998.3L887.4,997.8L890.4,997.2L893.4,996.5L896.3,995.7L899.1,994.7L901.9,993.7L904.6,992.6L907.3,991.3L909.8,990L912.3,988.5L914.8,986.9L917.1,985.2Z", "k": "M502,40L578,40L578,96L710,96L710,170L578,170L578,300L502,300L502,170L370,170L370,96L502,96ZM210,300L870,300A110,110 0 0 1 870,520L210,520A110,110 0 0 1 210,300ZM300,550L780,550L780,600L670,600L670,700L752,778L328,778L410,700L410,600L300,600ZM919.4,983.4L921.5,981.5L923.6,979.5L925.5,977.3L927.3,975L929,972.6L930.5,970L931.7,967.6L959.8,905.5L960.3,904.4L960.8,903.1L961.3,901.9L961.7,900.6L962,899.3L962.3,897.9L962.6,896.6L962.8,895.3L963,893.9L963.1,892.6L963.2,891.2L963.2,889.9L963.2,888.5L963.1,887.2L963,885.8L962.8,884.5L962.6,883.1L962.3,881.8L962,880.5L961.7,879.2L961.3,877.9L960.8,876.6L960.3,875.3L959.8,874.2L941.6,834L138.4,834L120.2,874.2L119.7,875.3L119.2,876.6L118.7,877.9L118.3,879.2L118,880.5L117.7,881.8L117.4,883.1L117.2,884.5L117,885.8L116.9,887.2L116.8,888.5L116.8,889.9L116.8,891.2L116.9,892.6L117,893.9L117.2,895.3L117.4,896.6L117.7,897.9L118,899.3L118.3,900.6L118.7,901.9L119.2,903.1L119.7,904.4L120.2,905.5L148.3,967.6L149.5,970L151,972.6L152.7,975L154.5,977.3L156.4,979.5L158.5,981.5L160.6,983.4L162.9,985.2L165.2,986.9L167.7,988.5L170.2,990L172.7,991.3L175.4,992.6L178.1,993.7L180.9,994.7L183.7,995.7L186.6,996.5L189.6,997.2L192.6,997.8L195.6,998.3L198.7,998.7L201.8,999L205,999.2L207.1,999.2L207.1,1029.6L247.5,1050L832.5,1050L872.9,1029.6L872.9,999.2L875,999.2L878.2,999L881.3,998.7L884.4,998.3L887.4,997.8L890.4,997.2L893.4,996.5L896.3,995.7L899.1,994.7L901.9,993.7L904.6,992.6L907.3,991.3L909.8,990L912.3,988.5L914.8,986.9L917.1,985.2Z"   /* small king (4 Player: kings can be taken there) */};
// can the side to move now win a knight or bigger for free, or with a cheaper piece? (a real hung piece)
function hungPiece(chess) {
  const tano = chess.turn() === "w" ? "b" : "w";
  return chess.moves({ verbose: true }).some((m) => m.captured && VALUE[m.captured] >= 3 &&
    (VALUE[m.piece] < VALUE[m.captured] || !chess.isAttacked(m.to, tano)));
}
function quip(group, piece, san, n) {
  if (Math.random() >= (QUIP_CHANCE[group] ?? 1)) return "";
  const list = QUIPS[group]; const line = list[Math.floor(Math.random() * list.length)];
  return line.replace("{piece}", PIECE_NAME[piece] || "piece").replace("{san}", san || "Ke2").replace("{n}", n);
}
const KILL_FX = true;          // glitch-tear animation when a piece is taken. false = off (captures look exactly like before)
// 4 Player online game server. "" = the Vercel function on BASE (polls every 1.5s). A Cloudflare Worker address
// (https://tanomate-4p.<subdomain>.workers.dev) = moves pushed live over a WebSocket. To try the Worker on one browser
// first, run localStorage.setItem("tanomate-4p-api", "<worker address>") in the console ("" or removeItem = back to Vercel).
// invite links go through this address (the chess Vercel project, play.tanodsgn.com added 2026-12-18) so message apps
// show the 4 Player preview card. "" = the Vercel project's own address (BASE)
const PLAY_4P = "https://play.tanodsgn.com";
const API_4P = "https://tanomate-4p.cdegaetadesign.workers.dev";   // Cloudflare (live push). "" = back to the Vercel function
const KILL_FX_MS = 280;        // how long the tear lasts
const CHECK_PULSE_S = 1.6;            // one slow breath every 1.6s on the king in check (lower = faster)
const WIN_GLITCH_MS = 140;     // one on/off flash of the winning piece + dot (even rhythm, no easing)
const ENDGAME_LIKE_MIDDLEGAME = false;  // true = endgames borrow the middlegame mistake rate. off: tano wants his real endgame stats (regraded 2026-11-29 with the same yardstick as moveLoss)
const BIG_MISTAKE = 20;        // Tano never makes a mistake this size with his queen or king
const CRUSHING_CP = 700;       // Tano this far ahead (about a rook+ or mate coming) → "resign" lines
const BLUNDER_LOSS = 20;       // your move gave away this much win chance → "???"
const UNDOS_PER_GAME = 1;      // take-backs allowed per game
const WIN_COUNT_LABEL = "Visitors who've beaten Chris: ";   // shared counter on the win screen (api/wins.js)
const WIN_GLITCH_TIMES = 6;    // how many flashes (6 x 140ms = under a second)
const SECTION_GAP = "1.5rem";   // space between every block (title, intro, ratings, status, buttons, play as, moves)
// phones only: the Cargo page has no padding (so the board lines up with HOME on desktop),
// so the game adds its own side padding on phones, plus room at the bottom for the menu key
const MOBILE_SIDE_PAD = "1.5rem";
const MOBILE_BOTTOM_PAD = "8rem";       // on screens this narrow or less, use the pixel pieces (like the nav icons)
const MULTIPV = 30;                   // how many moves the engine scores, so the bot can pick "human" ones
const THINK_MS = [550, 1500];         // how long tano "thinks" (min, max), in milliseconds
const RESIGN_CP = -700;               // tano considers resigning when he is this far behind (centipawns)
// finishing the job, endgames only (middlegames stay fully human, so a lucky tactic doesn't turn into a demolition).
// A forced mate on the board is always played (fastest one). Hugely ahead (about a queen up)
// it still plays like a person, but only picks between moves that keep pressing (close to the engine's best),
// so a won ending gets converted instead of shuffling. Up "only" a rook, it plays its normal human game.
const MATE_CP = 9000;                  // engine scores at or above this are a forced mate
const CRUSH_CP = 1500;                 // about a queen ahead
const BARE_CP = 800;                   // ...or clearly ahead while you're down to king and pawns (endgame technique kicks in)
const CRUSH_SLACK_CP = 150;
const CRUSH_SLIP = 0.25;               // share of crushing moves that still use his normal (sloppier) pick            // when crushing, moves within this of the best stay in the pool
const CRUSH_DEPTH = 14, CRUSH_DEPTH_MOBILE = 12;   // deeper look for a mate when crushing

// ─────────────────────────────────────────────────────────────────────────────
let BASE = "";
let BOOK = null;
const STORE_KEY = "tanobot-game-v1";
const fen4 = (fen) => fen.split(" ").slice(0, 4).join(" ");
const winPct = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
// How bad a move is. Win chance alone hides blunders when you're already way ahead (up a queen, hanging
// a bishop only costs ~6% win chance), so material thrown away also counts: ~300cp (a piece) = 25.
const CP_CLAMP = 1500;
const clampCp = (cp) => Math.max(-CP_CLAMP, Math.min(CP_CLAMP, cp));
const moveLoss = (bestCp, cp) => Math.max(0, winPct(bestCp) - winPct(cp), (clampCp(bestCp) - clampCp(cp)) / 12);
const FILES = "abcdefgh";
const rand = (a, b) => a + Math.random() * (b - a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isMobile = () => matchMedia("(max-width: 768px), (pointer: coarse)").matches;
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
function track(name, params) { try { if (typeof window.gtag === "function") window.gtag("event", name, params || {}); } catch (e) {} }

// ── Engine (Stockfish in a web worker) ──────────────────────────────────────
let engine = null;
function makeEngine() {
  const js = BASE + "/chess/stockfish.js", wasm = BASE + "/chess/stockfish.wasm";
  let worker;
  if (new URL(js).origin === location.origin) worker = new Worker(js);
  else {
    // the site and the engine live on different domains, so start the worker from a tiny blob that pulls the engine in
    const blob = new Blob(["importScripts(" + JSON.stringify(js) + ");"], { type: "application/javascript" });
    worker = new Worker(URL.createObjectURL(blob) + "#" + encodeURIComponent(wasm));
  }
  let listener = null;
  worker.onmessage = (e) => listener && listener(String(e.data));
  const ready = new Promise((res) => { listener = (l) => { if (l === "uciok") res(); }; worker.postMessage("uci"); });
  let busy = Promise.resolve();
  return {
    ready,
    // returns [{ uci, cp }] from the side to move's point of view, best first
    analyse(fen, depth, multipv) {
      const run = async () => {
        await ready;
        const lines = new Map();
        const done = new Promise((res) => {
          listener = (l) => {
            if (l.startsWith("info") && l.includes(" pv ")) {
              const d = +(l.match(/ depth (\d+)/) || [])[1];
              const k = +((l.match(/ multipv (\d+)/) || [])[1] || 1);
              const s = l.match(/ score (cp|mate) (-?\d+)/);
              const mv = (l.match(/ pv (\S+)/) || [])[1];
              if (!s || !mv || / (lowerbound|upperbound)/.test(l)) return;
              const cp = s[1] === "cp" ? +s[2] : (+s[2] > 0 ? 10000 - +s[2] * 10 : -10000 - +s[2] * 10);
              const prev = lines.get(k);
              if (!prev || d >= prev.d) lines.set(k, { uci: mv, cp, d });
            } else if (l.startsWith("bestmove")) res();
          };
        });
        worker.postMessage("setoption name MultiPV value " + multipv);
        worker.postMessage("position fen " + fen);
        worker.postMessage("go depth " + depth);
        await done;
        // keep one line per move (the deepest), best first
        const byMove = new Map();
        for (const v of lines.values()) if (!byMove.has(v.uci) || v.d > byMove.get(v.uci).d) byMove.set(v.uci, v);
        return [...byMove.values()].sort((a, b) => b.cp - a.cp);
      };
      busy = busy.then(run, run);
      return busy;
    },
    stop() { worker.postMessage("stop"); },
  };
}

// ── "Play like tano" ────────────────────────────────────────────────────────
function phaseOf(chess) {
  if (chess.history().length < 20) return "opening";
  const v = { n: 3, b: 3, r: 5, q: 9 };
  let m = 0;
  for (const row of chess.board()) for (const sq of row) if (sq && v[sq.type]) m += v[sq.type];
  return m <= 26 ? "endgame" : "middlegame";
}
function tagsOf(mv) {
  const t = [mv.piece];
  if (mv.san.startsWith("O-O-O")) t.push("castleQ"); else if (mv.san.startsWith("O-O")) t.push("castleK");
  if (mv.captured) t.push("capture");
  if (/[+#]/.test(mv.san)) t.push("check");
  if (mv.piece === "p" && Math.abs(+mv.to[1] - +mv.from[1]) === 2) t.push("pawn2");
  return t;
}
function pickWeighted(items, weightOf) {
  const total = items.reduce((a, it) => a + weightOf(it), 0);
  let r = Math.random() * total;
  for (const it of items) { r -= weightOf(it); if (r <= 0) return it; }
  return items[items.length - 1];
}
// moves tano only plays when trolling (rim knights, crab pawns, king walks): never in the opening
function trollMove(mv, ply, inCheck) {
  if (mv.piece === "n" && /^[ah]/.test(mv.to) && !mv.captured) return true;
  if (mv.piece === "p" && /^[ah]/.test(mv.from) && !mv.captured && ply < 12) return true;
  return false;   // king walks: only the bongcloud, see kingWander()
}
const uciOf = (mv) => mv.from + mv.to + (mv.promotion || "");
const FREE_GAP_CP = 150;        // a capture this much better than any quiet move = free material
const TAKE_FREE = { opening: 1, middlegame: 0.85, endgame: 0.85 };   // how often tano grabs it
const OPENING_MAX_LOSS = 6;     // in the opening tano doesn't give away more than this much win chance (%)
const BOOK_VETO_LOSS = 20;      // a remembered move that loses this much (hangs a piece) is skipped; gambits stay
// obvious free material: the best move is a capture and it's far better than every non-capture
// you just took something: if taking back is right (not doing it would be a real mistake), Chris always takes back.
// nobody at any level "forgets" to recapture a queen
function recapture(chess, lines) {
  if (!lines.length) return null;
  const last = chess.history({ verbose: true }).pop();
  if (!last || !last.captured) return null;
  const moves = new Chess(chess.fen()).moves({ verbose: true });
  const byUci = new Map(moves.map((m) => [uciOf(m), m]));
  const back = lines.find((l) => { const m = byUci.get(l.uci); return m && m.captured && m.to === last.to; });
  if (!back) return null;
  const skip = lines.find((l) => { const m = byUci.get(l.uci); return m && !(m.captured && m.to === last.to); });
  if (skip && moveLoss(back.cp, skip.cp) < BIG_MISTAKE) return null;   // not taking back is fine here, so let him choose
  return byUci.get(back.uci).san;
}
function freeGrab(chess, lines) {
  if (!lines.length) return null;
  const moves = new Chess(chess.fen()).moves({ verbose: true });
  const byUci = new Map(moves.map((m) => [uciOf(m), m]));
  const best = byUci.get(lines[0].uci);
  if (!best || !best.captured) return null;
  const quiet = lines.find((l) => { const m = byUci.get(l.uci); return m && !m.captured; });
  if (quiet && lines[0].cp - quiet.cp < FREE_GAP_CP) return null;
  return Math.random() < (TAKE_FREE[phaseOf(chess)] || 0.85) ? best.san : null;
}
// how much win chance a move gives away, from the engine lines (null if the engine didn't list it)
function lossOf(lines, uci) {
  const l = lines.find((x) => x.uci === uci);
  return l ? moveLoss(lines[0].cp, l.cp) : null;
}
// tano's rule: the only king walk allowed is the bongcloud (Ke2 / Ke7 in the first couple of moves).
// otherwise, while the bot can still castle, it never wanders its king around (out of check, or the engine's top move, is fine)
function kingWander(chess, mv) {
  if (mv.piece !== "k" || /^O-O/.test(mv.san) || chess.inCheck() || phaseOf(chess) === "endgame") return false;
  const ply = chess.history().length;
  if (ply <= 3 && (mv.san === "Ke2" || mv.san === "Ke7")) return false;   // bongcloud
  const rights = chess.fen().split(" ")[2] || "-";
  return chess.turn() === "w" ? /[KQ]/.test(rights) : /[kq]/.test(rights);
}
function bookMove(chess, lines) {
  if (!BOOK || chess.history().length >= BOOK_PLIES) return null;
  const entry = BOOK.book[fen4(chess.fen())];
  if (!entry) return null;
  const ply = chess.history().length, inCheck = chess.inCheck();
  const legal = entry.filter(([san]) => {
    let mv; try { mv = new Chess(chess.fen()).move(san); } catch (e) { return false; }
    if (!mv || trollMove(mv, ply, inCheck) || kingWander(chess, mv)) return false;
    const loss = lines ? lossOf(lines, uciOf(mv)) : null;
    return loss == null || loss < BOOK_VETO_LOSS;   // gambits lose a little and stay; hanging a piece doesn't
  });
  if (!legal.length) return null;
  const [san, n] = pickWeighted(legal, (e) => e[1]);
  const total = legal.reduce((a, e) => a + e[1], 0);
  return { san, n, total };
}
// crushing but no forced mate yet: a human-looking choice between moves that keep the pressure on.
// raw centipawns here (no win-chance cap), so "still winning" no longer counts as "as good as the best"
function barePieces(chess) {
  const you = chess.turn() === "w" ? "b" : "w";
  for (const row of chess.board()) for (const sq of row) if (sq && sq.color === you && sq.type !== "k" && sq.type !== "p") return false;
  return true;
}
function pressMove(chess, lines) {
  const best = lines[0].cp, pool = [];
  for (const l of lines) {
    const diff = best - l.cp;
    if (diff > CRUSH_SLACK_CP) continue;
    let mv; try { mv = new Chess(chess.fen()).move({ from: l.uci.slice(0, 2), to: l.uci.slice(2, 4), promotion: l.uci[4] || "q" }); } catch (e) { continue; }
    pool.push({ san: mv.san, w: Math.exp(-diff / 50) });
  }
  return pool.length ? pickWeighted(pool, (c) => c.w).san : null;
}
// Stockfish scores every move; tano's own mistake rate decides how much winning chance to give away,
// and his habits pick between moves that are about that good.
function humanMove(chess, lines) {
  const phase = phaseOf(chess);
  // endgames: tano's real endgame numbers look too clean (once a game is decided, almost every move grades as "accurate"),
  // so endings borrow his middlegame error rate. errors stay proportional (cp-based loss), so a winning bot doesn't fall apart.
  const acc = BOOK && BOOK.accuracy && BOOK.accuracy[phase === "endgame" && ENDGAME_LIKE_MIDDLEGAME ? "middlegame" : phase];
  const style = (BOOK && BOOK.style && BOOK.style[phase]) || {};
  const edges = (BOOK && BOOK.buckets) || [2, 5, 10, 20, 35];
  const cands = [];
  for (const l of lines) {
    let mv;
    try { mv = new Chess(chess.fen()).move({ from: l.uci.slice(0, 2), to: l.uci.slice(2, 4), promotion: l.uci[4] || "q" }); } catch (e) { continue; }
    const loss = moveLoss(lines[0].cp, l.cp);
    // Chris blunders pieces, not his queen or king: no big mistakes made by walking either one into trouble
    // (endgame exception: quiet king slips are allowed, like a wrong step in a pawn race, as long as nothing is left hanging)
    if (loss >= BIG_MISTAKE && (mv.piece === "q" || (mv.piece === "k" && phase !== "endgame")) && l !== lines[0]) continue;
    // endgame errors are believable ones only: a bigger mistake that just leaves a piece for the taking is skipped
    if (phase === "endgame" && loss >= BIG_MISTAKE && l !== lines[0]) {
      const after = new Chess(chess.fen()); after.move(mv.san);
      if (hungPiece(after)) continue;
    }
    if (kingWander(chess, mv) && l !== lines[0]) continue;
    if (phase === "opening" && (loss >= OPENING_MAX_LOSS || trollMove(mv, chess.history().length, chess.inCheck())) && l !== lines[0]) continue;
    let b = edges.findIndex((e) => loss < e); if (b < 0) b = edges.length;
    const w = tagsOf(mv).reduce((a, t) => a * (style[t] || 1), 1);
    cands.push({ san: mv.san, cp: l.cp, loss, bucket: b, w });
  }
  if (!cands.length) return null;
  const dist = acc ? acc.dist : [1];
  const want = pickWeighted(dist.map((p, i) => ({ i, p })), (x) => x.p).i;
  let pool = [];
  for (let off = 0; off <= edges.length && !pool.length; off++) {
    for (const b of off ? [want - off, want + off] : [want]) pool.push(...cands.filter((c) => c.bucket === b));
  }
  const pick = pickWeighted(pool, (c) => c.w);
  return { san: pick.san, loss: pick.loss, bestCp: lines[0].cp };
}

// ── UI ──────────────────────────────────────────────────────────────────────
const css = `
  :host { all: initial; display: block; visibility: inherit; }   /* "all: initial" would otherwise force it visible when the page hides it */
  * { box-sizing: border-box; margin: 0; padding: 0; }
  .wrap {
    --bg: #191919; --fg: #DCDCDC; --strong: #fff; --mute: #7A7A7A;   /* solid greys (same look on #191919) so emojis stay full color */ --line: rgba(255,255,255,.12);
    --field: rgba(255,255,255,.07); --btn-line: rgba(255,255,255,.18); --thumb: #3a3a3a;
    --glitch-hi: #ffffff; --glitch-lo: rgba(255,255,255,.25);
    --pink: ${PINK}; --pink-dark: ${PINK_DARK};
    font: ${BODY_SIZE}/1.35 ${BRAND_FONT}; color: var(--fg); -webkit-font-smoothing: antialiased;
    container-type: inline-size; width: 100%;
    touch-action: manipulation;   /* no double-tap zoom anywhere on the game (pinch zoom still works) */
  }
  @media (max-width: ${PIXEL_PIECES_BELOW}px) {
    .wrap { padding: 0 ${MOBILE_SIDE_PAD} ${MOBILE_BOTTOM_PAD}; }
  }
  .wrap.light {
    --bg: #D9D9D9; --fg: #2C2C2C; --strong: #191919; --mute: #6F6F6F; --line: rgba(25,25,25,.15);
    --field: rgba(25,25,25,.06); --btn-line: #AEAEAE; --thumb: #AEAEAE;
    --glitch-hi: #e78cf9; --glitch-lo: #9d649f;
  }
  .wrap, .wrap * { transition: color .4s ease, border-color .4s ease; }
  /* phones / narrow columns: title, board, then status right under it */
  .layout { display: flex; flex-direction: column; gap: ${SECTION_GAP}; }
  .panel { display: contents; }
  .title { order: 1; } .lede { order: 2; } .stats { order: 3; }
  .board-col { order: 4; margin: .4rem 0 .2rem; display: flex; flex-direction: column; gap: .75rem; min-width: 0; }
  .wrap { --dot-nudge: ${MOBILE_TITLE_DOT_NUDGE}px; }
  .foot { order: 11; }   /* phones: record + visitors count at the very bottom, under Moves */
  .status { order: 6; } .row-btns { order: 7; } .side-pick { order: 8; }   /* phones: Mode (and White / Black) under the board, after the game buttons (tano 2026-12-18, all modes) */ .caps { order: 9; } .move-list { order: 10; }
  .row-btns { display: flex; }
  .row-btns .btn { flex: 1 1 auto; white-space: nowrap; }
  .seg { width: 100%; } .seg button { flex: 1; text-align: center; }
  @container (min-width: ${TWO_COLUMN_AT}px) {
    .layout { display: grid; gap: 1.5rem; grid-template-columns: minmax(0, ${BOARD_MAX}) minmax(0, ${PANEL_MAX}); align-items: start; }
    .panel { display: flex; flex-direction: column; gap: ${SECTION_GAP}; }
    .board-col { margin: 0; order: 0; }
    .caps { order: 6; } .move-list { order: 9; }
    .side-pick { order: 3; }   /* desktop: Mode right after the intro in every mode (Tano: title, text, ratings; other modes: just the title) */
    .board-col { position: relative; }
    .wrap .side-pick .pa-lbl { display: none; } .wrap .side-pick .mode-lbl { display: inline; } .wrap .side-pick .mode-tog { display: grid; }
    .wrap .side-pick.open .mode-list { display: grid; }
    .wrap .side-pick .mode-list { max-width: 26rem; }
    .wrap .side-pick .mv-head { display: flex; justify-content: space-between; box-sizing: border-box; width: 100%; max-width: 26rem; border: 1px solid var(--btn-line); padding: .65rem .8rem; }
    .board-col .evalrow { flex-direction: row; position: absolute; left: 0; right: 0; top: calc(100% + .75rem); }
    .layout { margin-bottom: calc(.75rem + ${EVAL_ICON}px); }
    .row-btns { display: flex; flex-wrap: wrap; }
    .row-btns .btn { flex: none; }
    .wrap { --dot-nudge: ${TITLE_DOT_NUDGE}px; }
    .seg { width: max-content; } .seg button { flex: none; }
    /* real record sits in the right column, bottom edge level with the board's bottom edge;
       if it wraps to two lines it grows upward */
    .panel { align-self: stretch; }
    .foot { order: 10; margin-top: auto; }
  }
  /* wide enough that the panel fits beside the board: panel height follows the board,
     the move list scrolls, so the record line always lands on the board's bottom edge */
  @container (min-width: 1000px) {
    .panel { height: 0; min-height: 100%; }
    .panel > * { flex-shrink: 0; }
    .panel > .move-list { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
    .move-list .moves { flex: 1 1 auto; min-height: 3em; max-height: none; align-content: start; }
  }

  /* Board */
  .board-wrap { position: relative; width: 100%; max-width: ${BOARD_MAX}; aspect-ratio: 1; user-select: none; -webkit-user-select: none;
                touch-action: none; -webkit-touch-callout: none; }
  .board { position: absolute; inset: 0; display: grid; grid-template-columns: repeat(8, 1fr); grid-template-rows: repeat(8, 1fr); }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
  .sq { position: relative; background: var(--sq-light); transition: none; }
  .sq.d { background: var(--sq-dark); }
  /* you won: the winning piece's square and the title dot glitch pink together, same stepped flicker as the buttons */
  .sq.win-glitch::after { content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 1;
    animation: win-glitch ${WIN_GLITCH_MS}ms steps(1, end) ${WIN_GLITCH_TIMES}; }
  .dot.win-glitch { animation: win-glitch ${WIN_GLITCH_MS}ms steps(1, end) ${WIN_GLITCH_TIMES}; }
  @keyframes win-glitch { 0%, 49.99% { background: var(--pink); } 50%, 100% { background: transparent; } }
  @media (prefers-reduced-motion: reduce) { .sq.win-glitch::after { animation: none; background: color-mix(in srgb, var(--pink) 45%, transparent); } .dot.win-glitch { animation: none; } }
  /* capture: the taken piece tears into slices that jerk sideways and vanish, its square flashes pink once */
  .kill { position: absolute; inset: 0; pointer-events: none; z-index: 2; }
  .kill > .pc { position: absolute; inset: 0; animation: kill-tear ${KILL_FX_MS}ms steps(1, end) both; }
  .kill > .pc:nth-child(1) { clip-path: inset(0 0 72% 0); --kx: -14%; }
  .kill > .pc:nth-child(2) { clip-path: inset(28% 0 48% 0); --kx: 11%; }
  .kill > .pc:nth-child(3) { clip-path: inset(52% 0 24% 0); --kx: -8%; }
  .kill > .pc:nth-child(4) { clip-path: inset(76% 0 0 0); --kx: 16%; }
  @keyframes kill-tear {
    0%   { transform: translateX(0); opacity: 1; }
    20%  { transform: translateX(var(--kx)); opacity: 1; }
    40%  { transform: translateX(calc(var(--kx) * -0.6)); opacity: .35; }
    60%  { transform: translateX(calc(var(--kx) * 1.6)); opacity: .9; }
    80%  { transform: translateX(calc(var(--kx) * 2.4)); opacity: .2; }
    100% { transform: translateX(calc(var(--kx) * 3)); opacity: 0; }
  }
  .sq.kill-flash::after { content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 1;
    animation: kill-flash ${KILL_FX_MS}ms steps(1, end) both; }
  @keyframes kill-flash { 0%, 35% { background: color-mix(in srgb, var(--pink) 55%, transparent); } 36%, 100% { background: transparent; } }
  @media (prefers-reduced-motion: reduce) { .kill { display: none; } .sq.kill-flash::after { animation: none; } }
  .sq.last::before, .sq.sel::before, .sq.check::before { content: ""; position: absolute; inset: 0; pointer-events: none; }
  .sq.last::before { background: color-mix(in srgb, var(--pink) 30%, transparent); }
  .sq.sel::before { background: color-mix(in srgb, var(--pink) 52%, transparent); }
  .sq.check::before { background: radial-gradient(circle, var(--pink) 0%, color-mix(in srgb, var(--pink) 45%, transparent) 45%, transparent 72%); }
  /* check pulse: the king's glow breathes while in check. CHECK_PULSE_S sets the speed */
  .sq.check::before { animation: check-pulse ${CHECK_PULSE_S}s ease-in-out infinite; }
  @keyframes check-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .55; transform: scale(.9); } }
  @media (prefers-reduced-motion: reduce) { .sq.check::before { animation: none; } }
  .sq.hint::after { content: ""; position: absolute; left: 50%; top: 50%; width: 16%; height: 16%; transform: translate(-50%, -50%);
                    border-radius: 50%; background: var(--pink); opacity: .75; pointer-events: none; }
  .sq.hint.cap::after { width: 80%; height: 80%; background: transparent; border: 2px solid var(--pink); opacity: .75; }
  .sq.over { box-shadow: inset 0 0 0 3px var(--pink); }
  /* captured material, in the panel under the status line: what you've taken, then what tano has taken, +N for whoever is ahead */
  .caps { display: grid; gap: .55rem; }
  /* everything in a row sits on one baseline: the piece bases and the bottom of the text line up */
  .caps .side { display: flex; align-items: center; gap: .75rem; min-width: 0; min-height: ${CAP_H}px; }
  .caps .who { flex: none; width: 3.2em; font: 500 ${SMALL_SIZE}/1 ${MONO_FONT}; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); }
  .caps .row { display: flex; align-items: center; gap: ${CAP_GAP}px; }
  .caps .adv { margin-left: 4px; }
  .caps .clk { margin-left: auto; font: 400 ${SMALL_SIZE}/1 ${NUM_FONT}; color: var(--mute); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .caps .clk.run { color: var(--fg); }
  .caps .clk.low { color: var(--pink, #e47bf9); }
  .wrap:not(.duo) .duo-clock { display: none !important; }   /* 2 Player only */
  .duo-clock { margin-top: 6px; width: 100%; max-width: 26rem; border: 1px solid var(--btn-line); box-sizing: border-box; }
  .dc-list .mode-opt { width: 100%; box-sizing: border-box; }
  .duo-clock .dc-head .nm { justify-content: space-between; width: 100%; }
  .dc-v { display: inline-flex; align-items: center; gap: .5rem; font: 500 ${SMALL_SIZE}/1 ${MONO_FONT}; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); }
  .dc-chev { width: 10px; height: 10px; }
  .dc-head[aria-expanded="true"] .dc-chev { transform: scaleY(-1); }
  .dc-head:disabled .dc-chev { visibility: hidden; }
  .dc-head:disabled { cursor: default; }
  .dc-sub { display: grid; border-top: 1px solid var(--btn-line); padding: 10px 6px 10px 26px; position: relative; }
  .dc-sub[hidden] { display: none; }
  .dc-sub::before { content: ""; position: absolute; left: 12px; top: var(--bt, 28px); bottom: var(--bb, 28px); width: 6px; border: 1px solid var(--btn-line); border-right: 0; background: var(--st, none); }
  .dc-sub .dc-opt { display: grid; grid-template-columns: 1fr auto; align-items: center; padding: .6rem .8rem; border: 0 !important; transition: background-color .22s ease; }
  .dc-sub .dc-opt::after { display: none !important; }
  .dc-opt:hover { background-color: color-mix(in srgb, var(--fg) 7%, transparent); }
  .dc-opt .ck { width: 18px; height: 18px; border-radius: 50%; box-shadow: inset 0 0 0 1px var(--btn-line); display: grid; place-items: center; }
  .dc-opt .ck svg { width: 10px; height: 10px; display: block; opacity: 0; }
  .dc-opt[aria-pressed="true"] { background: var(--field); }
  .dc-opt[aria-pressed="true"] .ck { background: var(--fg); box-shadow: none; }
  .dc-opt[aria-pressed="true"] .ck svg { opacity: 1; color: var(--bg); }
  .caps .grp { display: flex; align-items: flex-end; }
  .caps svg { height: ${CAP_H}px; flex: none; display: block; overflow: visible; stroke: var(--bg); stroke-width: 70; stroke-linejoin: miter; paint-order: stroke; }   /* no outline: the page-color stroke only shows where pieces overlap, as a cut gap */
  /* captured pieces keep their real colors from the board */
  .caps .cw { fill: var(--w-pl); }
  .caps .cb { fill: var(--b-pxfill, var(--b-pk)); }
  .caps .adv { font: 400 ${SMALL_SIZE}/1 ${NUM_FONT}; color: var(--mute); }
  /* trim label + number boxes to cap height, so centering puts the caps on the pieces' center line in any font */
  .caps .who, .caps .adv { text-box: trim-both cap alphabetic; }
  .caps .adv:empty { display: none; }
  /* optional win/lose bar under the board, off by default; the tiny caption under the board turns it on */
  /* eval: a small +/- button with the bar beside it, on the same line (bar never adds a line).
     desktop: under the board, button left. phones: on the record line, button right */
  .evalrow { display: flex; flex-direction: row-reverse; align-items: center; gap: .6rem; min-width: 0; }   /* phones: under the board, EVAL +/- on the right */
  .evalbar { visibility: hidden; position: relative; flex: 1 1 auto; min-width: 24px; max-width: ${BOARD_MAX}; height: 3px; background: var(--b-pk); }
  .evalbar i { position: absolute; top: 0; bottom: 0; left: 0; width: 50%; background: var(--w-pl); transition: width .5s ease; }
  .evalbar.flip i { left: auto; right: 0; }
  .wrap.eval-on .evalbar { visibility: visible; }
  .evaltog { flex: none; height: ${EVAL_ICON}px; padding: 0; margin: 0; background: none; border: 0; box-shadow: none; cursor: pointer;
             color: var(--mute); opacity: .8; display: flex; align-items: center; gap: .45em;
             font: 500 ${SMALL_SIZE}/1 ${MONO_FONT}; letter-spacing: .04em; text-transform: uppercase; }
  .evaltog .lbl { text-box: trim-both cap alphabetic; }
  .evaltog svg { width: ${EVAL_ICON}px; height: ${EVAL_ICON}px; flex: none; display: block; }
  .evaltog:hover { opacity: 1; color: var(--fg); }
  .evaltog { position: relative; }
  .evaltog::after { content: ""; position: absolute; inset: -3px -4px; pointer-events: none; }
  .evaltog:hover::after { animation: glitch .45s steps(1, end) forwards; }
  .light .evaltog:hover::after { animation: glitch-light .45s steps(1, end) forwards; }
  /* Moves: collapsed by default, a square arrow button opens it */
  .mv-head { display: flex; align-items: center; gap: .6rem; margin-bottom: .5rem; }
  .move-list:not(.open) .mv-head { margin-bottom: 0; }
  /* Mode dropdown header (desktop): the whole row is the button, outline + arrow on the right */
  .mv-head.bar { cursor: pointer; position: relative; overflow: hidden; }
  .mv-head.bar::after { content: ""; position: absolute; inset: 0; pointer-events: none; }
  .mv-head.bar:hover::after { animation: glitch .45s steps(1, end) forwards; }
  .light .mv-head.bar:hover::after { animation: glitch-light .45s steps(1, end) forwards; }
  .mv-tog { flex: none; box-sizing: border-box; -webkit-appearance: none; appearance: none; width: ${MV_TOG}px; height: ${MV_TOG}px; min-width: ${MV_TOG}px; max-height: ${MV_TOG}px;
            aspect-ratio: 1; font-size: 0; line-height: 0; padding: 0; margin: 0; display: grid; place-items: center; cursor: pointer;
            background: none; border: 0; border-radius: 0; box-shadow: none; color: var(--fg); }
  .mv-tog svg { width: 100%; height: 100%; display: block; transition: transform .2s ease; }
  /* Moves keeps the square grey arrow button (tano), same grey + white + glitch as the other buttons */
  /* square: whole pixels, about 1px taller than the MOVES caps on each side, centered on them (label box trimmed to caps) */
  .move-list .mv-head { align-items: center; }
  .move-list .mv-head .label { text-box: trim-both cap alphabetic; }
  .move-list .mv-tog { width: ${MV_SQ}px; height: ${MV_SQ}px; min-width: ${MV_SQ}px; max-height: ${MV_SQ}px; background: ${BTN_BG}; color: ${BTN_FG}; position: relative; overflow: visible; }
  .move-list .mv-tog::before { content: ""; position: absolute; inset: -6px; }   /* bigger tap target, invisible */
  .move-list .mv-tog svg { width: ${MV_SQ}px; height: ${MV_SQ}px; }
  .move-list .mv-tog::after { content: ""; position: absolute; inset: 0; pointer-events: none; }
  .move-list .mv-tog:hover::after { animation: glitch .45s steps(1, end) forwards; }
  .light .move-list .mv-tog:hover::after { animation: glitch-light .45s steps(1, end) forwards; }
  .move-list.open .mv-tog svg, .side-pick.open .mode-tog svg { transform: scaleY(-1); }
  .mode-name { color: var(--fg); margin-left: 1em; }
  .side-pick:not(.open) .mode-list { display: none; }
  .side-pick.open .mode-list { margin-bottom: .9rem; }
  .wrap .side-pick.open .mv-head { margin-bottom: 6px; }   /* panels hang right under the bar */
  /* MODE dropdown: a stack of panels, one per mode */
  .mode-list { width: 100%; max-width: 26rem; border: 1px solid var(--btn-line); }
  .mode-opt { display: grid; gap: .3rem; text-align: left; padding: .7rem .8rem; margin: 0; background: none; border: 0; border-radius: 0; box-shadow: none;
              cursor: pointer; color: var(--fg); position: relative; overflow: hidden; }
  .mode-opt + .mode-opt { border-top: 1px solid var(--btn-line); }
  .mode-opt .nm { font: 500 ${BTN_SIZE}/1.1 ${BRAND_FONT}; display: flex; align-items: center; gap: .5rem; }
  .mode-opt[aria-pressed="true"] { background: var(--field); }
  .mode-opt .ds { font: 400 ${SMALL_SIZE}/1.35 ${BRAND_FONT}; color: var(--mute); }
  .mode-opt::after { content: ""; position: absolute; inset: 0; pointer-events: none; }
  .mode-opt:hover::after { animation: glitch .45s steps(1, end) forwards; }
  .light .mode-opt:hover::after { animation: glitch-light .45s steps(1, end) forwards; }
  .wrap.duo .side-seg, .wrap.duo .evalrow, .wrap.duo .lede, .wrap.duo .stats { display: none; }   /* 2 Player: just the TANOMATE title up top, like 4 Player */
  /* 4 Player (in testing) brings its own board + panel (four-player.js); hide the 2 player pieces */
  .wrap.four .board-wrap, .wrap.four .evalrow, .wrap.four .lede, .wrap.four .stats, .wrap.four .side-seg,
  .wrap.four .panel > .status, .wrap.four .panel > .row-btns, .wrap.four .panel > .caps, .wrap.four .panel > .move-list, .wrap.four .panel > .foot { display: none; }
  .wrap.four .side-pick:not(.open) .mv-head { margin-bottom: 0; }
  .wrap.four .layout { margin-bottom: 0; }
  .wrap.four .panel { height: auto; }
  .tag { font: 500 .62rem/1 ${MONO_FONT}; letter-spacing: .06em; text-transform: uppercase; color: var(--pink); margin-left: .6em; vertical-align: .15em; }
  .light .tag { color: var(--pink-dark); }
  .side-pick .mv-head { margin-bottom: .9rem; }
  .wrap.duo .side-pick:not(.open) .mv-head { margin-bottom: 0; }
  /* MODE picker: an outline bar on desktop and phones (opens the stacked mode panels) */
  .side-pick .pa-lbl { display: none; } .side-pick .mode-lbl { display: inline; } .side-pick .mode-tog { display: grid; }
  .side-pick.open .mode-list { display: grid; }
  .side-pick .mv-head { display: flex; justify-content: space-between; align-items: center; box-sizing: border-box; width: 100%; border: 1px solid var(--btn-line); padding: .65rem .8rem; }
  .side-pick .mode-list { max-width: none; }
  .move-list:not(.open) .moves { display: none; }
  /* tactical board (desktop, plus phones while TACTICAL_ON_PHONES is true). halftone dark squares, hairline grid, corner-bracket reticles, + crosshairs, thin eval bar */
  @media ${TACTICAL_ON_PHONES ? "all" : `(min-width: ${PIXEL_PIECES_BELOW + 1}px)`} {
    .sq { box-shadow: inset 0 0 0 .5px var(--line); }
    /* halftone lines drift slowly left to right. the hatch tile is one line period (6px * sqrt2) so it repeats with no seams */
    .sq.d { background: repeating-linear-gradient(135deg, var(--sq-hatch) 0 1px, transparent 1px 6px) 0 0 / ${HATCH_TILE}px ${HATCH_TILE}px, var(--sq-dark);
            animation: hatch-drift ${HATCH_DRIFT_S}s linear infinite; }
    @keyframes hatch-drift { to { background-position: ${HATCH_TILE}px 0, 0 0; } }
    @media (prefers-reduced-motion: reduce) { .sq.d { animation: none; } }
    .sq.sel::before { background: none; }
    .sq.sel::after, .sq.hint.cap::after { content: ""; position: absolute; inset: 0; z-index: 3; pointer-events: none; opacity: 1; border: 0; border-radius: 0;
      width: auto; height: auto; transform: none; --c: var(--pink); --k: 2px; --len: 18%;
      background:
        linear-gradient(var(--c), var(--c)) top left / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) top left / var(--k) var(--len) no-repeat,
        linear-gradient(var(--c), var(--c)) top right / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) top right / var(--k) var(--len) no-repeat,
        linear-gradient(var(--c), var(--c)) bottom left / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) bottom left / var(--k) var(--len) no-repeat,
        linear-gradient(var(--c), var(--c)) bottom right / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) bottom right / var(--k) var(--len) no-repeat; }
    .sq.hint.cap::after { inset: 0; }   /* same bracket size as the selected square; brackets sit on the edge so they never touch the piece */
    .sq.hint:not(.cap)::after { width: 100%; height: 100%; border-radius: 0; opacity: 1;
      background: linear-gradient(var(--pink), var(--pink)) center / 20% 2px no-repeat, linear-gradient(var(--pink), var(--pink)) center / 2px 20% no-repeat; }
    .sq.over { box-shadow: inset 0 0 0 .5px var(--line); }
    .sq.over::after { content: ""; position: absolute; inset: 0; z-index: 3; pointer-events: none; border: 0; opacity: 1; width: auto; height: auto; transform: none; border-radius: 0;
      --c: var(--pink); --k: 2px; --len: 18%;
      background:
        linear-gradient(var(--c), var(--c)) top left / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) top left / var(--k) var(--len) no-repeat,
        linear-gradient(var(--c), var(--c)) top right / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) top right / var(--k) var(--len) no-repeat,
        linear-gradient(var(--c), var(--c)) bottom left / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) bottom left / var(--k) var(--len) no-repeat,
        linear-gradient(var(--c), var(--c)) bottom right / var(--len) var(--k) no-repeat, linear-gradient(var(--c), var(--c)) bottom right / var(--k) var(--len) no-repeat; }
  }
  .pc { position: absolute; inset: 0; z-index: 2; pointer-events: none; }
  .pc svg { width: 100%; height: 100%; display: block; fill: var(--pk); }
  .pc.w { --pl: var(--w-pl); --pk: var(--w-pk); --ps: var(--w-ps); --pd: var(--w-pd); --fc: var(--w-pl); --kc: var(--w-kc); }
  .pc.b { --pl: var(--b-pl); --pk: var(--b-pk); --ps: var(--b-ps); --pd: var(--b-pd); --fc: var(--b-pxfill, var(--b-pk)); --kc: var(--b-kc); --kcs: var(--b-kcs, none); }   /* --kc: king cross color per theme (BOARD.*.kc) */
  @media (max-width: ${PIXEL_PIECES_BELOW}px) {   /* phones: black pieces (and king cross) can take their own tint */
    .pc.b { --pk: var(--b-pk-phone, var(--b-pk)); --fc: var(--b-pxfill, var(--b-pk-phone, var(--b-pk))); --kc: var(--b-pk-phone, var(--b-kc)); }
  }
  .pc.lift { opacity: .3; }
  .pc.slide { transition: transform .19s cubic-bezier(.3,.6,.3,1); }
  .ghost { position: absolute; z-index: 10; pointer-events: none; width: 12.5%; height: 12.5%; transform: translate(-50%, -50%) scale(1.12); }
  .board-wrap.busy { cursor: var(--tano-cursor, progress); }

  /* promotion picker */
  .promo { position: absolute; inset: 0; z-index: 20; display: grid; place-items: center; background: color-mix(in srgb, var(--bg) 70%, transparent); }
  .promo[hidden] { display: none; }
  .promo .row { display: grid; grid-template-columns: repeat(4, 1fr); width: 60%; background: var(--bg); border: 1px solid var(--line); }
  .promo button { aspect-ratio: 1; position: relative; }
  .promo button:hover { background: var(--field); }

  /* Panel */
  .title { display: flex; align-items: center; gap: 9px; font-family: ${BRAND_FONT}; font-size: ${TITLE_SIZE}; font-weight: 700;
           letter-spacing: .04em; text-transform: uppercase; color: var(--strong); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--pink); flex: none; transform: translateY(calc(var(--dot-nudge) * -1)); }
  .dot.think { animation: blink .9s steps(1, end) infinite; }
  @keyframes blink { 0%,100% { background: var(--pink); } 50% { background: var(--pink-dark); } }
  .lede { color: var(--strong); font: 700 ${HEADER_SIZE}/1.15 ${BRAND_FONT}; min-height: 2.3em; }
  .stats { display: grid; grid-template-columns: repeat(3, auto); justify-content: start; gap: .2rem 1.4rem; }
  .stat .k, .label { font: 500 ${SMALL_SIZE}/1.2 ${MONO_FONT}; letter-spacing: .04em; text-transform: uppercase; color: var(--mute); }
  .stat .v { font: 500 ${BODY_SIZE}/1.3 ${MONO_FONT}; color: var(--strong); font-variant-numeric: tabular-nums; }
  .status { border-top: 1px solid var(--line); padding-top: 1.75rem; display: flex; flex-direction: column; gap: .35rem; }
  .status .main { font: 700 ${TITLE_SIZE}/1.2 ${MONO_FONT}; letter-spacing: .04em; text-transform: uppercase; color: var(--strong); min-height: 1.2em; }
  .status .sub { color: var(--mute); min-height: 1.35em; }
  .status .sub b { color: var(--fg); font-weight: inherit; }
  .win-cta { display: flex; gap: 8px; flex-wrap: wrap; margin-top: .6rem; }
  .win-cta .btn { text-decoration: none; }
  .win-cta .btn.mail { background: ${PINK}; color: #ffffff; font-weight: 700; }
  .win-cta[hidden], .win-count[hidden] { display: none; }
  .row-btns .btn[hidden] { display: none; }
  .row-btns .btn.ic:not([hidden]), .f4-panel .row-btns .btn.ic:not([hidden]) { flex: none; padding: .7em; }   /* Pause / Resume = icon only, square: same height as the text buttons (tano) */
  .btn.ic .t { display: grid; place-items: center; width: 1em; height: 1em; line-height: 0; }
  .btn.ic svg { width: 12px; height: 12px; display: block; }
  .win-count { font-variant-numeric: tabular-nums; }

  .seg { display: flex; gap: 6px; max-width: 100%; }
  .seg button { box-shadow: inset 0 0 0 1px ${BTN_BG}; color: var(--fg); }
  .seg button[aria-pressed="true"] { background: ${BTN_BG}; color: ${BTN_FG}; box-shadow: none; }
  .row-btns { gap: 8px; }

  button { all: unset; cursor: var(--tano-cursor, pointer); box-sizing: border-box; }
  /* button labels (and clickable header rows) can't be highlighted by a click-drag (tano 2026-12-19) */
  button, .mv-head, .mode-head { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  button:focus-visible { outline: 1px solid var(--fg); outline-offset: 2px; }
  .btn, .seg button { font: 500 ${BTN_SIZE}/1 ${BRAND_FONT}; padding: ${BTN_PAD}; display: inline-flex; align-items: center; justify-content: center; border-radius: ${RADIUS}; }
  .btn { background: ${BTN_BG}; color: ${BTN_FG}; position: relative; overflow: hidden; }
  .btn:disabled { opacity: .35; cursor: var(--tano-cursor, default); }
  .btn::after, .seg button::after { content: ""; position: absolute; inset: 0; pointer-events: none; }
  .seg button { position: relative; overflow: hidden; }
  .btn:not(:disabled):hover::after, .btn:focus-visible::after, .seg button:hover::after { animation: glitch .45s steps(1, end) forwards; }
  .light .btn:not(:disabled):hover::after, .light .seg button:hover::after { animation: glitch-light .45s steps(1, end) forwards; }
  .seg button:disabled { opacity: .35; cursor: var(--tano-cursor, default); }
  .seg button:disabled:hover::after { animation: none; }
  @keyframes glitch {
    0% { background-color: rgba(255,255,255,0); } 10% { background-color: rgba(255,255,255,.35); } 20% { background-color: rgba(0,0,0,.35); }
    30% { background-color: rgba(255,255,255,.3); } 40% { background-color: rgba(0,0,0,.4); } 52% { background-color: rgba(255,255,255,.22); }
    62% { background-color: rgba(0,0,0,.35); } 75% { background-color: rgba(255,255,255,.12); } 85%, 100% { background-color: rgba(119,119,119,.3); }
  }
  /* light mode (tano): no pink, just the normal button grey flickering with a lighter grey, settling back on the normal grey */
  @keyframes glitch-light {
    0% { background-color: rgba(255,255,255,0); } 10% { background-color: rgba(255,255,255,.28); } 20% { background-color: rgba(255,255,255,0); }
    30% { background-color: rgba(255,255,255,.22); } 40% { background-color: rgba(255,255,255,0); } 52% { background-color: rgba(255,255,255,.18); }
    62% { background-color: rgba(255,255,255,0); } 75% { background-color: rgba(255,255,255,.12); } 85%, 100% { background-color: rgba(255,255,255,0); }
  }
  .btn, .btn::after, .seg button, .seg button::after { transition: none; }
  /* the glitch layer sits under the label, so the text stays white (not greyed) when the flicker settles */
  .btn > *, .seg button > *, .mode-opt > *, .mv-head.bar > *, .evaltog > *, .move-list .mv-tog svg { position: relative; z-index: 1; }

  .moves { font: 400 ${SMALL_SIZE}/1.55 ${NUM_FONT}; color: var(--fg);
           scrollbar-width: none;
           display: grid; grid-template-columns: 2.4em 5.5em 5.5em; justify-content: start; column-gap: .6em; max-height: 13.5em; overflow-y: auto; }
  .moves .n { color: var(--mute); }
  .moves::-webkit-scrollbar { display: none; }   /* no visible scroll bar, it still scrolls (tano) */
  .moves .cur { color: var(--pink); }
  .light .moves .cur { color: #a24db5; }
  .moves:empty::before { content: "No moves yet."; grid-column: 1 / -1; color: var(--mute); font-family: ${BRAND_FONT}; font-size: ${BODY_SIZE}; }
  .foot { color: var(--mute); font-size: ${SMALL_SIZE}; line-height: 1.4; }
  /* Monument Grotesk has tall built-in space above the capitals, which pushes text down in buttons and
     next to the dot. Trim every label to its cap height so centering is optical, not font-metric. */
  .t { display: block; text-box: trim-both cap alphabetic; }
  @supports not (text-box: trim-both cap alphabetic) { .t { position: relative; top: var(--trim-fallback, -2px); } }
  .err { color: var(--pink); }
`;

// Pixel pieces for phones: "#" is the piece; a 1-pixel outline is added around it automatically.
const PIXEL = {
  p: ["............", ".....##.....", "....####....", "....####....", ".....##.....", "....####....", ".....##.....", "....####....", "...######...", "..########..", ".##########.", ".##########."],
  r: [".##.####.##.", ".##.####.##.", ".##########.", "..########..", "...######...", "...######...", "...######...", "...######...", "...######...", "..########..", ".##########.", ".##########."],
  n: ["....##.#....", "...#######..", "..#########.", ".###.######.", ".##..######.", "......#####.", ".....######.", "....#######.", "...########.", "..########..", ".##########.", ".##########."],
  b: [".....##.....", "....####....", "...####.#...", "...###.##...", "...##.###...", "...######...", "....####....", ".....##.....", "....####....", "..########..", ".##########.", ".##########."],
  q: [".#...##...#.", ".#...##...#.", ".##..##..##.", ".###.##.###.", ".##########.", "..########..", "...######...", "...######...", "...######...", "..########..", ".##########.", ".##########."],
  k: [".....##.....", "...######...", ".....##.....", ".....##.....", "..########..", ".##########.", ".##########.", "..########..", "...######...", "...######...", ".##########.", ".##########."],
};
const pixelCache = {};
function pixelSvg(type) {
  if (pixelCache[type]) return pixelCache[type];
  const m = PIXEL[type], H = m.length + 2, W = m[0].length + 2;
  const on = (x, y) => y >= 1 && y <= m.length && x >= 1 && x <= m[0].length && m[y - 1][x - 1] === "#";
  let fill = "", line = "";
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (on(x, y)) fill += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
    else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) line += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  }
  return (pixelCache[type] = `<svg class="px" viewBox="-2.5 -3 ${W + 5} ${H + 5}" shape-rendering="crispEdges" aria-hidden="true"><g style="fill:var(--ps)">${line}</g><g style="fill:var(--fc)">${fill}</g></svg>`);
}
const usePixels = () => PIXEL_PIECES_ON_PHONES && matchMedia(`(max-width: ${PIXEL_PIECES_BELOW}px)`).matches;

const PIECES = {"wp":"<path d=\"M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z\" stroke-width=\"1.5\" stroke-linecap=\"round\" style=\"fill:var(--pl);stroke:var(--ps)\"/>","wb":"<g fill-rule=\"evenodd\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" style=\"fill:none;stroke:var(--ps)\"><g stroke-linecap=\"butt\" style=\"fill:var(--pl)\"><path d=\"M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z\"/><path d=\"M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z\"/><path d=\"M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z\"/></g><path d=\"M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5\" stroke-linejoin=\"miter\"/></g>","wn":"<g fill-rule=\"evenodd\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" style=\"fill:none;stroke:var(--ps)\"><path d=\"M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21\" style=\"fill:var(--pl)\"/><path d=\"M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3\" style=\"fill:var(--pl)\"/><path d=\"M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z\" style=\"fill:var(--pk)\"/></g>","wr":"<g fill-rule=\"evenodd\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" style=\"fill:var(--pl);stroke:var(--ps)\"><path d=\"M9 39h27v-3H9v3zm3-3v-4h21v4H12zm-1-22V9h4v2h5V9h5v2h5V9h4v5\" stroke-linecap=\"butt\"/><path d=\"M34 14l-3 3H14l-3-3\"/><path d=\"M31 17v12.5H14V17\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\"/><path d=\"M31 29.5l1.5 2.5h-20l1.5-2.5\"/><path d=\"M11 14h23\" stroke-linejoin=\"miter\" style=\"fill:none\"/></g>","wq":"<g fill-rule=\"evenodd\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" style=\"fill:var(--pl);stroke:var(--ps)\"><path d=\"M8 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zm16.5-4.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM41 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM16 8.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM33 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0z\"/><path d=\"M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14l2 12z\" stroke-linecap=\"butt\"/><path d=\"M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z\" stroke-linecap=\"butt\"/><path d=\"M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0\" style=\"fill:none\"/></g>","wk":"<g fill-rule=\"evenodd\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" style=\"fill:none;stroke:var(--ps)\"><path d=\"M22.5 11.63V6M20 8h5\" stroke-linejoin=\"miter\"/><path d=\"M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\" style=\"fill:var(--pl)\"/><path d=\"M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z\" style=\"fill:var(--pl)\"/><path d=\"M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0\"/></g>","bp":"<path d=\"M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z\" stroke-width=\"1.5\" stroke-linecap=\"round\" style=\"stroke:var(--ps)\"/>","bb":"<g fill-rule=\"evenodd\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" style=\"fill:none;stroke:var(--ps)\"><g stroke-linecap=\"butt\" style=\"fill:var(--pk)\"><path d=\"M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z\"/><path d=\"M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z\"/><path d=\"M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z\"/></g><path d=\"M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5\" stroke-linejoin=\"miter\" style=\"stroke:var(--pd)\"/></g>","bn":"<g fill-rule=\"evenodd\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" style=\"fill:none;stroke:var(--ps)\"><path d=\"M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21\" style=\"fill:var(--pk)\"/><path d=\"M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3\" style=\"fill:var(--pk)\"/><path d=\"M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z\" style=\"fill:var(--pd);stroke:var(--pd)\"/><path d=\"M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z\" style=\"fill:var(--pd);stroke:none\"/></g>","br":"<g fill-rule=\"evenodd\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" style=\"stroke:var(--ps)\"><path d=\"M9 39h27v-3H9v3zm3.5-7l1.5-2.5h17l1.5 2.5h-20zm-.5 4v-4h21v4H12z\" stroke-linecap=\"butt\"/><path d=\"M14 29.5v-13h17v13H14z\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\"/><path d=\"M14 16.5L11 14h23l-3 2.5H14zM11 14V9h4v2h5V9h5v2h5V9h4v5H11z\" stroke-linecap=\"butt\"/><path d=\"M12 35.5h21m-20-4h19m-18-2h17m-17-13h17M11 14h23\" stroke-width=\"1\" stroke-linejoin=\"miter\" style=\"fill:none;stroke:var(--pd)\"/></g>","bq":"<g fill-rule=\"evenodd\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" style=\"stroke:var(--ps)\"><g style=\"stroke:none\"><circle cx=\"6\" cy=\"12\" r=\"2.75\"/><circle cx=\"14\" cy=\"9\" r=\"2.75\"/><circle cx=\"22.5\" cy=\"8\" r=\"2.75\"/><circle cx=\"31\" cy=\"9\" r=\"2.75\"/><circle cx=\"39\" cy=\"12\" r=\"2.75\"/></g><path d=\"M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z\" stroke-linecap=\"butt\"/><path d=\"M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z\" stroke-linecap=\"butt\"/><path d=\"M11 38.5a35 35 1 0 0 23 0\" stroke-linecap=\"butt\" style=\"fill:none\"/><path d=\"M11 29a35 35 1 0 1 23 0m-21.5 2.5h20m-21 3a35 35 1 0 0 22 0m-23 3a35 35 1 0 0 24 0\" style=\"fill:none;stroke:var(--pd)\"/></g>","bk":"<g fill-rule=\"evenodd\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" style=\"fill:none;stroke:var(--ps)\"><path d=\"M22.5 11.63V6\" stroke-linejoin=\"miter\"/><path d=\"M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\" style=\"fill:var(--pk)\"/><path d=\"M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z\" style=\"fill:var(--pk)\"/><path d=\"M20 8h5\" stroke-linejoin=\"miter\"/><path d=\"M32 29.5s8.5-4 6.03-9.65C34.15 14 25 18 22.5 24.5l.01 2.1-.01-2.1C20 18 9.906 14 6.997 19.85c-2.497 5.65 4.853 9 4.853 9\" style=\"stroke:var(--pd)\"/><path d=\"M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0\" style=\"stroke:var(--pd)\"/></g>"};
// tano's own industrial / aviation set (desktop). Drawn on 1080 artboards; one shape per piece,
// colored by --fc (body) and --ps (outline). PIECE_PAD widens the viewBox so pieces sit ~10% smaller in the square.
const PIECE_PAD = 60;
const TANO_PIECES = {"p": "<g transform=\"translate(0 3.44)\"><polygon fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" points=\"222.67 824.08 222.67 1016.53 252.55 1031.62 827.45 1031.62 857.33 1016.53 857.33 824.08 222.67 824.08\"/> <polygon fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" points=\"765.78 796.08 540.06 796.08 314.22 796.08 438.79 618.28 540.06 609.44 641.34 618.28 765.78 796.08\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M871.85,980.21H208.15c-21.04,0-39.61-9.23-45.74-22.74l-27.98-61.7c-2.76-6.09-2.76-12.6,0-18.69l27.98-61.7c6.13-13.51,24.7-22.74,45.74-22.74h663.7c21.04,0,39.61,9.23,45.74,22.74l27.98,61.7c2.76,6.09,2.76,12.6,0,18.69l-27.98,61.7c-6.13,13.51-24.7,22.74-45.74,22.74Z\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M907.27,651.52l-208.45-6.81c-105.82-3.46-211.81-3.46-317.64,0l-208.45,6.81,178.29-320.04c10.2-18.31,33.44-31.33,60.86-34.09l21.38-2.16c70.81-7.14,142.68-7.14,213.49,0l21.38,2.16c27.43,2.76,50.66,15.78,60.86,34.09l178.29,320.04Z\"/></g>", "r": "<rect fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" x=\"295.67\" y=\"534.02\" width=\"488.67\" height=\"287.7\"/> <polygon fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" points=\"222.67 827.52 222.67 1019.97 252.55 1035.06 827.45 1035.06 857.33 1019.97 857.33 827.52 222.67 827.52\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M871.85,983.65H208.15c-21.04,0-39.61-9.23-45.74-22.74l-27.98-61.7c-2.76-6.09-2.76-12.6,0-18.69l27.98-61.7c6.13-13.51,24.7-22.74,45.74-22.74h663.7c21.04,0,39.61,9.23,45.74,22.74l27.98,61.7c2.76,6.09,2.76,12.6,0,18.69l-27.98,61.7c-6.13,13.51-24.7,22.74-45.74,22.74Z\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M905.71,645.73c-107.87,13.31-230.26,22.43-364.72,22.48-135.26.04-258.31-9.1-366.69-22.48v-335.25h731.42v335.25Z\"/> <polygon fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" points=\"174.29 343.61 119.34 343.61 119.34 274.12 262.74 217.72 817.26 217.72 960.66 295.06 960.66 343.61 905.71 343.61 174.29 343.61\"/> <line fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"26.12\" stroke-linecap=\"square\" x1=\"669.37\" y1=\"558.97\" x2=\"411.29\" y2=\"558.97\"/> <line fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"26.12\" stroke-linecap=\"square\" x1=\"667.06\" y1=\"495.63\" x2=\"413.6\" y2=\"495.63\"/> <line fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"26.12\" stroke-linecap=\"square\" x1=\"667.06\" y1=\"431.81\" x2=\"413.6\" y2=\"431.81\"/>", "n": "<g transform=\"translate(0 5.48)\"><path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M227,969.16h636.96s-47.28-585.82-47.28-585.82l103.47-105.96V97.28s-308.55,0-308.55,0l-150.95,38.94-164.66,153.26-148.24,35.87-46.18,79.07c-7.18,16.38-.1,34.82,17.03,44.37l150.36,83.81,36.38-5.22,266.46-52.3-34.97,67.41-184.04,55.82-47.45-70.93,266.46-52.3-34.97,67.41-78.35,26.31-231.47,400.37Z\"/> <path fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"31.18\" stroke-linecap=\"round\" stroke-linejoin=\"round\" d=\"M257.28,403.49l-.2-9.48c-.16-7.62-9.06-12.16-17.2-8.78l-9.01,3.74,26.41,14.52Z\"/> <path fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M548.62,194.69c-16.58,0-41.12,0-41.12,0l-118.48,113.25,114.19,27.04,45.42-140.29Z\"/> <polygon fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" points=\"252.55 896.48 827.45 896.48 857.33 911.57 857.33 925.81 857.33 1000.25 857.33 1014.49 827.45 1029.58 252.55 1029.58 222.67 1014.49 222.67 1000.25 222.67 925.81 222.67 911.57 252.55 896.48\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M208.15,974.72h663.7c21.04,0,39.61-9.23,45.74-22.74l27.98-61.7c2.76-6.09,2.76-12.6,0-18.69l-27.98-61.7c-6.13-13.51-24.7-22.74-45.74-22.74H208.15c-21.04,0-39.61,9.23-45.74,22.74l-27.98,61.7c-2.76,6.09-2.76,12.6,0,18.69l27.98,61.7c6.13,13.51,24.7,22.74,45.74,22.74Z\"/></g>", "b": "<g transform=\"translate(0 8.93)\"><rect fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" x=\"486.99\" y=\"393.82\" width=\"106.02\" height=\"278.11\"/> <polygon fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" points=\"765.78 786.28 540.06 786.28 314.22 786.28 418.32 616.8 540.06 599.64 661.69 616.8 765.78 786.28\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" stroke-linecap=\"round\" d=\"M761.01,228.05c0-62.87-442.01-62.87-442.01,0,0,.12,0,.23,0,.35h0v277.66l89.23,139.31h262.52l90.27-141.08V228.41h0c0-.12,0-.24,0-.35ZM452.08,586.85l-64.53-100.17v-98.9c39.52,37.57,92.96,60.63,151.8,60.63s113.46-23.58,153.1-61.9v100.17l-62.8,100.17h-177.57Z\"/> <polygon fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" points=\"827.45 893.03 252.55 893.03 222.67 908.12 222.67 922.36 222.67 996.8 222.67 1011.04 252.55 1026.13 827.45 1026.13 857.33 1011.04 857.33 996.8 857.33 922.36 857.33 908.12 827.45 893.03\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M871.85,974.72H208.15c-21.04,0-39.61-9.23-45.74-22.74l-27.98-61.7c-2.76-6.09-2.76-12.6,0-18.69l27.98-61.7c6.13-13.51,24.7-22.74,45.74-22.74h663.7c21.04,0,39.61,9.23,45.74,22.74l27.98,61.7c2.76,6.09,2.76,12.6,0,18.69l-27.98,61.7c-6.13,13.51-24.7,22.74-45.74,22.74Z\"/> <ellipse fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" stroke-linecap=\"round\" cx=\"540\" cy=\"262.63\" rx=\"281.43\" ry=\"178.62\"/> <line fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"31.18\" stroke-linecap=\"square\" x1=\"538.77\" y1=\"210.59\" x2=\"541.23\" y2=\"314.68\"/> <line fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"31.18\" stroke-linecap=\"square\" x1=\"414.41\" y1=\"262.63\" x2=\"665.59\" y2=\"262.63\"/></g>", "q": "<polygon fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" points=\"765.78 817.94 540.06 817.94 314.22 817.94 418.32 648.45 540.06 631.3 661.69 648.45 765.78 817.94\"/> <polygon fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" points=\"222.67 827.52 222.67 1019.97 252.55 1035.06 827.45 1035.06 857.33 1019.97 857.33 827.52 222.67 827.52\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M871.85,983.65H208.15c-21.04,0-39.61-9.23-45.74-22.74l-27.98-61.7c-2.76-6.09-2.76-12.6,0-18.69l27.98-61.7c6.13-13.51,24.7-22.74,45.74-22.74h663.7c21.04,0,39.61,9.23,45.74,22.74l27.98,61.7c2.76,6.09,2.76,12.6,0,18.69l-27.98,61.7c-6.13,13.51-24.7,22.74-45.74,22.74Z\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M540,55.85c-265.41,0-480.57,97.65-480.57,125.69,0,19.75,106.75,36.86,262.6,45.26v61.16l37.11,16.71v175.17h59.17v188.37h243.37v-188.37h59.16v-175.17l37.11-21.04v-56.83c155.86-8.39,262.6-25.51,262.6-45.26,0-28.04-215.16-125.69-480.56-125.69Z\"/> <line fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"31.18\" x1=\"427.01\" y1=\"426.88\" x2=\"427.01\" y2=\"237.58\"/> <line fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"31.18\" x1=\"502.34\" y1=\"426.88\" x2=\"502.34\" y2=\"237.58\"/> <line fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"31.18\" x1=\"577.66\" y1=\"426.88\" x2=\"577.66\" y2=\"237.58\"/> <line fill=\"none\" stroke=\"var(--ps)\" stroke-width=\"31.18\" x1=\"652.99\" y1=\"426.88\" x2=\"652.99\" y2=\"237.58\"/> <rect fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" x=\"370.62\" y=\"620.22\" width=\"338.77\" height=\"72.56\"/>", "k": "<g transform=\"translate(0 4.20)\"><polygon stroke=\"var(--kcs, none)\" stroke-width=\"31.18\" stroke-linejoin=\"miter\" paint-order=\"stroke\" fill=\"var(--kc)\" points=\"716.84 103.83 559.17 103.83 559.17 36.1 520.83 36.1 520.83 103.83 363.16 103.83 363.16 142.17 520.83 142.17 520.83 432.72 559.17 432.72 559.17 142.17 716.84 142.17 716.84 103.83\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M831.06,623.61c-73.27,16.87-467.52,26.39-582.13,0-20.12-3.56-57.02-12.51-94.55-37.36-27.69-18.33-50.86-42.08-67.47-69.89h0c-36.81-61.66-36.81-135.6,0-197.25h0c33.21-55.63,92.69-95,162.02-107.25,75.83-15.64,468.91-23.35,582.13,0,20.12,3.56,57.02,12.51,94.55,37.36,27.69,18.33,50.86,42.08,67.47,69.89h0c36.81,61.66,36.81,135.6,0,197.25h0c-33.21,55.63-92.69,95-162.02,107.25Z\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M540,506.93c-161.17,0-291.82,26.67-291.82,43.7,0,11.99,64.82,22.39,159.46,27.48v37.14l22.54,116.52h35.93v114.39h147.78v-114.39h35.93l22.54-119.15v-34.51c94.64-5.1,159.46-15.49,159.46-27.48,0-17.03-130.65-43.7-291.82-43.7Z\"/> <polygon fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" points=\"222.67 823.32 222.67 1015.77 252.55 1030.86 827.45 1030.86 857.33 1015.77 857.33 823.32 222.67 823.32\"/> <path fill=\"var(--fc)\" stroke=\"var(--ps)\" stroke-width=\"31.18\" d=\"M871.85,979.45H208.15c-21.04,0-39.61-9.23-45.74-22.74l-27.98-61.7c-2.76-6.09-2.76-12.6,0-18.69l27.98-61.7c6.13-13.51,24.7-22.74,45.74-22.74h663.7c21.04,0,39.61,9.23,45.74,22.74l27.98,61.7c2.76,6.09,2.76,12.6,0,18.69l-27.98,61.7c-6.13,13.51-24.7,22.74-45.74,22.74Z\"/></g>"};
const pieceSvg = (color, type) => usePixels() ? pixelSvg(type)
  : `<svg viewBox="${-PIECE_PAD} ${-PIECE_PAD} ${1080 + 2 * PIECE_PAD} ${1080 + 2 * PIECE_PAD}" aria-hidden="true">${TANO_PIECES[type]}</svg>`;
const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
// Alt text for the board (the board is drawn in code, so Cargo's ALT menu can't reach it).
// Screen readers and Google read these; nothing changes on screen.
const BOARD_LABEL = "TANOMATE chess board";
const BOARD_ALT = "Chess board for TANOMATE, a chess bot trained on Chris DeGaetano's own games. On desktop the pieces are a custom industrial and aviation set designed by Chris: rotor-disc king and queen, turret rook, mast-radar bishop and an aircraft-head knight.";

const SCRAMBLE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=/<>[]_-";
const SCR_UP = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", SCR_LO = "abcdefghijklmnopqrstuvwxyz", SCR_NUM = "0123456789";
function scrChar(c) {
  const pool = /[0-9]/.test(c) ? SCR_NUM : /[A-Z]/.test(c) ? SCR_UP : /[a-z]/.test(c) ? SCR_LO : "";
  return pool ? pool[Math.floor(Math.random() * pool.length)] : c;
}
// Each character sits in a box locked to the width of its real letter, so the scrambled
// text takes exactly the same space as the final text: no extra lines, no jumping spacing.
// Words stay unbreakable, so line breaks happen in the same places as the final text.
function scramble(el, text, ms = 900) {
  if (el.__scr) cancelAnimationFrame(el.__scr);
  if (reduceMotion() || !el.isConnected) { el.textContent = text; el.__scr = null; return; }
  el.textContent = "";
  const boxes = [];
  for (const part of text.split(/( +)/)) {
    if (!part) continue;
    if (part.trim() === "") { el.appendChild(document.createTextNode(part)); continue; }
    const word = document.createElement("span");
    word.style.whiteSpace = "nowrap";
    for (const c of part) {
      const b = document.createElement("span");
      b.textContent = c;
      b.style.cssText = "display:inline-block;text-align:center;overflow:visible;white-space:pre";
      word.appendChild(b); boxes.push([b, c]);
    }
    el.appendChild(word);
  }
  for (const [b] of boxes) b.style.width = b.getBoundingClientRect().width + "px";
  const order = boxes.map((_, i) => i);
  const t0 = performance.now();
  const frame = (now) => {
    const p = Math.min(1, (now - t0) / ms);
    const settled = Math.floor(p * boxes.length);
    for (let i = 0; i < boxes.length; i++) {
      const [b, c] = boxes[order[i]];
      b.textContent = i < settled ? c : scrChar(c);
    }
    if (p < 1 && el.isConnected) el.__scr = requestAnimationFrame(frame);
    else { el.textContent = text; el.__scr = null; }
  };
  frame(t0);   // starts scrambled on the very first paint, then resolves
  el.__scr = requestAnimationFrame(frame);
}

function buildUI() {
  const host = document.createElement("div");
  host.className = "tanobot-host";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${css}</style>
  <div class="wrap">
    <div class="layout">
      <div class="board-col">
      <div class="board-wrap" role="group" aria-label="${BOARD_LABEL}">
        <p class="sr-only">${BOARD_ALT}</p>
        <div class="board"></div>
        <div class="promo" hidden><div class="row"></div></div>
      </div>
      <div class="evalrow"><button class="evaltog" type="button" aria-pressed="false" aria-label="Show eval bar"></button><div class="evalbar" aria-hidden="true"><i></i></div></div>
      </div>
      <div class="panel">
        <div class="title"><span class="dot"></span><span class="name">${NAME}</span></div>
        <p class="lede"></p>
        <div class="stats">${["Rapid", "Daily", "Blitz"].map((k) => `<div class="stat"><div class="k">${k}</div><div class="v" data-v>${Array.from({ length: 4 }, () => scrChar("0")).join("")}</div></div>`).join("")}</div>
        <div class="side-pick">
          <div class="mv-head mode-head"><div class="label"><span class="pa-lbl">Play as</span><span class="mode-lbl">Mode <span class="mode-name">Tano</span></span></div><button class="mv-tog mode-tog" type="button" aria-expanded="false" aria-label="Change mode"><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 3.25L5 6.75L8.5 3.25" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="square"/></svg></button></div>
          <div class="mode-list" role="group" aria-label="Mode">${MODES.map(([k, t, d, tag]) => `<button class="mode-opt" type="button" data-mode="${k}" aria-pressed="${k === "bot"}"><span class="nm">${t}${tag ? `<span class="tag">${tag}</span>` : ""}</span><span class="ds">${d}</span></button>`).join("")}</div>
          <div class="seg side-seg" role="group" aria-label="Play as">
            <button data-side="w" aria-pressed="true"><span class="t">White</span></button><button data-side="b" aria-pressed="false"><span class="t">Black</span></button>
          </div>
          <div class="dc-list duo-clock"><button class="mode-opt dc-head" type="button" aria-expanded="false"><span class="nm">Clock<span class="dc-v"><span class="v"></span><svg class="dc-chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 3.25L5 6.75L8.5 3.25" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="square"/></svg></span></span></button><div class="dc-sub" hidden>${DUO_CLOCKS.map((k) => `<button class="mode-opt dc-opt" type="button" data-dtc="${k}" aria-pressed="false"><span class="nm">${DUO_CLOCK_NAME[k]}</span><span class="ck" aria-hidden="true"><svg viewBox="0 0 10 10"><path d="M1.8 5.2L4 7.3L8.3 2.8" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="square"/></svg></span></button>`).join("")}</div></div>
        </div>
        <div class="row-btns">
          <button class="btn primary" data-act="new"><span class="t">New game</span></button>
          <button class="btn" data-act="undo"><span class="t">Undo</span></button>
          <button class="btn" data-act="flip"><span class="t">Flip</span></button>
          <button class="btn ic" data-act="pause" aria-label="Pause clock" title="Pause" hidden><span class="t">${PAUSE_ICON}</span></button>
          <button class="btn" data-act="resign"><span class="t">Resign</span></button>
        </div>
        <div class="status" aria-live="polite"><div class="main t"></div><div class="sub"></div><div class="win-cta" hidden><a class="btn mail" target="_blank" rel="noopener"><span class="t">Email Chris \u2197</span></a></div></div>
        <div class="caps" aria-label="Captured pieces"><div class="side me"><span class="who">You</span><span class="row"></span><span class="clk" data-c="w" hidden></span></div><div class="side them"><span class="who">Tano</span><span class="row"></span><span class="clk" data-c="b" hidden></span></div></div>
        <div class="move-list">
          <div class="mv-head"><div class="label">Moves</div><button class="mv-tog" type="button" aria-expanded="false" aria-label="Show moves"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 4.75L3.5 3.75L6 6.25L8.5 3.75L9.5 4.75L6 8.25Z" fill="currentColor"/></svg></button></div>
          <div class="moves"></div>
        </div>
        <div class="foot"><div class="foot-text"><div class="win-count" hidden></div><div class="record"></div></div></div>
      </div>
    </div>
  </div>`;
  return { host, root };
}

function boot(base) {
  BASE = base;
  // load tano's Adobe Fonts kit (OCR-A) once, unless the site already has it
  if (FONT_CSS && !document.querySelector(`link[href="${FONT_CSS}"]`)) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = FONT_CSS; document.head.appendChild(l);
  }
  const { host, root } = buildUI();
  const $ = (s) => root.querySelector(s);
  const wrap = $(".wrap"), boardEl = $(".board"), boardWrap = $(".board-wrap");
  const mainEl = $(".status .main"), subEl = $(".status .sub"), movesEl = $(".moves"), dot = $(".dot");

  let chess = new Chess();
  let me = "w";                 // the visitor's color
  let sidePref = "w";
  let mode = "bot";            // "bot" = vs Tano, "duo" = two people on one device (legal moves, no bot)
  let duoTc = "off"; try { const v = localStorage.getItem(DUO_CLOCK_KEY); if (DUO_CLOCKS.includes(v)) duoTc = v; } catch (e) {}
  const freshDuoClk = () => (DUO_TC_MS[duoTc] ? { tc: duoTc, left: { w: DUO_TC_MS[duoTc][0], b: DUO_TC_MS[duoTc][0] }, at: 0 } : null);
  let dcOpen = false;   // 2 Player clock menu open; picking a clock closes it (tano)
  let duoClk = null, duoClkT = 0;   // { tc, left: ms per color as of `at`, at: when the mover's time started (0 = no move yet) }
  let orient = "w";
  // captured material rows under the board (replaced the eval bar: it gave the game away)
  const capMe = $(".caps .me .row"), capThem = $(".caps .them .row");
  const capIcon = (t, c, i) => {
    const [x, w] = CAP_INK[t], px = CAP_H * w / 1020;
    const ml = i ? `margin-left:${(-px * (1 - CAP_STEP[t])).toFixed(2)}px;` : "";
    return `<svg class="c${c}" viewBox="${x} 30 ${w} 1020" style="width:${px.toFixed(2)}px;${ml}"><path fill-rule="evenodd" d="${CAP_PIECES[t]}"/></svg>`;
  };
  // optional win/lose bar under the board (hidden by default). white's share, from the engine's view of the bot's position
  let evalWhite = 50;
  const evalEl = $(".evalbar"), evalFill = $(".evalbar i"), evalTog = $(".evaltog");
  let evalOn = EVAL_DEFAULT_ON;
  try { const v = localStorage.getItem("tanomate-eval"); if (v === "on" || v === "off") evalOn = v === "on"; } catch (e) {}
  function showEval() {
    wrap.classList.toggle("eval-on", evalOn);
    evalTog.innerHTML = `<span class="lbl">Eval</span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 6H11${evalOn ? "" : "M6 1V11"}" stroke="currentColor" stroke-width="2" fill="none"/></svg>`;
    evalTog.setAttribute("aria-label", evalOn ? "Hide eval bar" : "Show eval bar");
    evalTog.setAttribute("aria-pressed", String(evalOn));
  }
  evalTog.addEventListener("click", () => { evalOn = !evalOn; try { localStorage.setItem("tanomate-eval", evalOn ? "on" : "off"); } catch (e) {} showEval(); });
  showEval();
  // Moves dropdown (closed by default; a visitor's choice is remembered)
  const mvList = $(".move-list"), mvTog = $(".move-list .mv-tog");
  let mvOpen = false;
  try { mvOpen = localStorage.getItem("tanomate-moves") === "open"; } catch (e) {}
  // keep the tiny Moves square on whole device pixels, so the arrow inside renders crisp and centered
  function showMoves() {
    mvList.classList.toggle("open", mvOpen);
    mvTog.setAttribute("aria-expanded", String(mvOpen));
    mvTog.setAttribute("aria-label", mvOpen ? "Hide moves" : "Show moves");
    if (mvOpen) movesEl.scrollTop = movesEl.scrollHeight;
  }
  mvTog.addEventListener("click", () => { mvOpen = !mvOpen; try { localStorage.setItem("tanomate-moves", mvOpen ? "open" : "closed"); } catch (e) {} showMoves(); });
  showMoves();
  function setEval(botCp) {
    if (botCp == null) return;
    const cp = clampCp(me === "w" ? -botCp : botCp);
    evalWhite = winPct(cp); paintEval();
  }
  function paintEval() {
    evalEl.classList.toggle("flip", orient === "b");
    evalFill.style.width = (over && over.result ? (over.result === "draw" ? 50 : (over.result === "win") === (me === "w") ? 100 : 0) : evalWhite).toFixed(1) + "%";
    const took = { w: [], b: [] };
    for (const m of chess.history({ verbose: true })) if (m.captured) took[m.color].push(m.captured);
    let mat = 0;   // material on the board, visitor minus tano (counts promotions too)
    const pov = mode === "duo" ? "w" : me;   // 2 Player: rows are White / Black
    for (const row of chess.board()) for (const p of row) if (p) mat += (p.color === pov ? 1 : -1) * VALUE[p.type];
    const draw = (list, c, adv) => "pnbrq".split("").map((t) => list.filter((x) => x === t)).filter((g) => g.length)
      .map((g) => `<span class="grp">${g.map((t, i) => capIcon(t, c, i)).join("")}</span>`).join("") + `<span class="adv">${adv > 0 ? "+" + adv : ""}</span>`;
    const tano = pov === "w" ? "b" : "w";
    capMe.innerHTML = draw(took[pov], tano, mat);
    capThem.innerHTML = draw(took[tano], pov, -mat);
  }
  let undosLeft = UNDOS_PER_GAME;
  let lastQuip = "";
  let expectCp = null;
  let said = new Set();  // stat lines already used this game
  let gambitSq = null; evalWhite = 50;   // square of a pawn Tano just offered in the opening   // engine score (Tano's side) right after his last move, to spot your blunders
  let selected = null;
  let gameId = 0;
  let botBusy = false;
  let over = null;              // { text, sub, result }
  let resignDecided = false;
  let lastSource = null;
  let started = false;

  // ── theme ──
  function applyTheme() {
    const light = document.documentElement.getAttribute("data-theme") === "light";
    wrap.classList.toggle("light", light);
    const t = BOARD[light ? "light" : "dark"];
    const s = wrap.style;
    s.setProperty("--sq-light", t.light); s.setProperty("--sq-dark", t.dark); s.setProperty("--sq-hatch", t.hatch);
    for (const k of ["pl", "pk", "ps", "pd", "kc"]) { s.setProperty("--w-" + k, t.white[k]); s.setProperty("--b-" + k, t.black[k]); }
    if (t.black.pxfill) s.setProperty("--b-pxfill", t.black.pxfill); else s.removeProperty("--b-pxfill");
    if (t.black.kcs) s.setProperty("--b-kcs", t.black.kcs); else s.removeProperty("--b-kcs");
    if (t.black.pkPhone) s.setProperty("--b-pk-phone", t.black.pkPhone); else s.removeProperty("--b-pk-phone");
  }
  applyTheme();
  try { matchMedia(`(max-width: ${PIXEL_PIECES_BELOW}px)`).addEventListener("change", () => render(false)); } catch (e) {}
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  // ── save / restore ──
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ moves: chess.history(), me, sidePref, orient, over, undosLeft, mode, clk: duoClk })); } catch (e) {}
  }
  function restore() {
    // testing: open the page with #test-win to get a mate-in-one (play Qxf7) and see the win celebration
    if (/test-win/.test(location.hash)) {
      const c = new Chess(); ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6"].forEach((m) => c.move(m));
      chess = c; me = "w"; sidePref = "w"; orient = "w"; over = null;
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
      return true;
    }
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (!s) return false;
      const c = new Chess();
      for (const m of s.moves || []) c.move(m);
      chess = c; me = s.me || "w"; sidePref = s.sidePref === "b" ? "b" : s.sidePref === "w" ? "w" : me; orient = s.orient || me; over = s.over || null; undosLeft = typeof s.undosLeft === "number" ? s.undosLeft : UNDOS_PER_GAME;
      mode = s.mode === "duo" || s.mode === "four" ? s.mode : "bot"; if (mode === "duo") me = c.turn();
      duoClk = s.clk && DUO_TC_MS[s.clk.tc] && s.clk.left ? s.clk : null;
      return true;
    } catch (e) { return false; }
  }

  // ── board rendering ──
  const squares = [];
  function squareAt(i) { // i = visual index 0..63, top-left first
    const r = Math.floor(i / 8), f = i % 8;
    return orient === "w" ? FILES[f] + (8 - r) : FILES[7 - f] + (r + 1);
  }
  for (let i = 0; i < 64; i++) { const d = document.createElement("div"); d.className = "sq"; boardEl.appendChild(d); squares.push(d); }

  function lastMove() { const h = chess.history({ verbose: true }); return h[h.length - 1] || null; }
  function kingSquare(color) {
    for (const row of chess.board()) for (const sq of row) if (sq && sq.type === "k" && sq.color === color) return sq.square;
  }
  let renderedPly = null;
  function render(anim) {
    const lm = lastMove();
    // capture: copy the taken piece before the board is redrawn, so it can be torn apart after
    let kill = null;
    const ply = chess.history().length, newMove = renderedPly !== null && ply === renderedPly + 1;
    renderedPly = ply;   // only a move that was just played gets the effect (not undo, flip, reload or re-renders)
    if (KILL_FX && newMove && lm && lm.captured && !reduceMotion()) {
      const vsq = lm.flags.includes("e") ? lm.to[0] + lm.from[1] : lm.to;   // en passant: the pawn sits beside the target
      const vEl = squares.find((x) => x.dataset.sq === vsq)?.querySelector(".pc");
      if (vEl) kill = { sq: vsq, html: vEl.outerHTML };
    }
    const hints = selected ? chess.moves({ square: selected, verbose: true }) : [];
    const checkSq = chess.inCheck() ? kingSquare(chess.turn()) : null;
    for (let i = 0; i < 64; i++) {
      const sq = squareAt(i), el = squares[i];
      const fi = FILES.indexOf(sq[0]), rk = +sq[1];
      el.dataset.sq = sq;
      el.className = "sq" + ((fi + rk) % 2 === 1 ? " d" : "");
      if (lm && (lm.from === sq || lm.to === sq)) el.classList.add("last");
      if (selected === sq) el.classList.add("sel");
      if (checkSq === sq) el.classList.add("check");
      const h = hints.find((m) => m.to === sq);
      if (h) el.classList.add("hint"), h.captured && el.classList.add("cap");
      const p = chess.get(sq);
      let html = "";
      if (p) html += `<div class="pc ${p.color}" data-p="${p.color}${p.type}">${pieceSvg(p.color, p.type)}</div>`;
      el.innerHTML = html;
      el.setAttribute("aria-label", sq + (p ? ", " + (p.color === "w" ? "white " : "black ") + NAMES[p.type] : ", empty"));
    }
    if (anim && lm && !reduceMotion()) slide(lm);
    if (kill) killFx(kill);
    renderMoves();
    paintEval();
  }
  function killFx(k) {
    const sqEl = squares.find((x) => x.dataset.sq === k.sq);
    if (!sqEl) return;
    const fx = document.createElement("div");
    fx.className = "kill";
    fx.innerHTML = k.html.repeat(4);
    fx.querySelectorAll(".pc").forEach((p) => p.classList.remove("slide"));
    sqEl.appendChild(fx);   // on top of the piece that just landed, so the tear reads
    sqEl.classList.remove("kill-flash"); void sqEl.offsetWidth; sqEl.classList.add("kill-flash");
    setTimeout(() => { fx.remove(); sqEl.classList.remove("kill-flash"); }, KILL_FX_MS + 40);
  }
  function visualPos(sq) {
    const f = FILES.indexOf(sq[0]), r = +sq[1];
    return orient === "w" ? { x: f, y: 8 - r } : { x: 7 - f, y: r - 1 };
  }
  function slide(mv) {
    const el = squares.find((s) => s.dataset.sq === mv.to)?.querySelector(".pc");
    if (!el) return;
    const a = visualPos(mv.from), b = visualPos(mv.to);
    el.style.transform = `translate(${(a.x - b.x) * 100}%, ${(a.y - b.y) * 100}%)`;
    el.getBoundingClientRect();
    el.classList.add("slide");
    el.style.transform = "";
    // castling: slide the rook too
    if (mv.san.startsWith("O-O")) {
      const rank = mv.to[1], long = mv.san.startsWith("O-O-O");
      const rf = (long ? "a" : "h") + rank, rt = (long ? "d" : "f") + rank;
      const rel = squares.find((s) => s.dataset.sq === rt)?.querySelector(".pc");
      if (rel) {
        const c = visualPos(rf), d = visualPos(rt);
        rel.style.transform = `translate(${(c.x - d.x) * 100}%, ${(c.y - d.y) * 100}%)`;
        rel.getBoundingClientRect(); rel.classList.add("slide"); rel.style.transform = "";
      }
    }
  }
  function renderMoves() {
    const h = chess.history();
    let html = "";
    for (let i = 0; i < h.length; i += 2) {
      html += `<span class="n">${i / 2 + 1}.</span><span${i === h.length - 1 ? ' class="cur"' : ""}>${h[i]}</span><span${i + 1 === h.length - 1 ? ' class="cur"' : ""}>${h[i + 1] || ""}</span>`;
    }
    movesEl.innerHTML = html;
    movesEl.scrollTop = movesEl.scrollHeight;
  }

  // ── status line ──
  let lastMain = "", booted = false;   // the status line only scrambles after the page has loaded
  function status(main, sub, scr = true) {
    if (main !== lastMain) { scr && booted ? scramble(mainEl, main, 600) : (mainEl.textContent = main); lastMain = main; }
    subEl.innerHTML = sub || "";
  }
  function sourceText(src) {
    if (!src) return "";
    if (src.type === "book") return src.total > 1
      ? `From memory: tano played <b>${src.san}</b> here ${src.n === src.total ? "every time" : Math.round((100 * src.n) / src.total) + "% of the time"}.`
      : `From memory: <b>${src.san}</b>, straight out of one of tano's games.`;
    if (src.loss >= 20 && src.hung) return `<b>${src.san}</b>. That one's a blunder. Very on brand.`;
    if (src.loss >= 10) return `Improvising: <b>${src.san}</b>. Not his best.`;
    return `Improvising: <b>${src.san}</b>.`;
  }
  function sideLocked() {
    if (over || mode === "duo") return false;
    const h = chess.history().length;
    return me === "w" ? h >= 1 : h >= 2;   // your first move is ply 1 as White, ply 2 as Black
  }
  function updateButtons() {
    const h = chess.history().length;
    root.querySelector('[data-act="resign"]').disabled = !!over || h < 2;
    root.querySelector('[data-act="undo"]').disabled = mode === "duo" ? (!!over || h === 0) : (!!over || botBusy || undosLeft < 1 || h === 0 || (me === "b" && h <= 1));
    root.querySelectorAll(".mode-list button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    // color is locked once you've made a move (New game unlocks it); before that, picking a color restarts with it
    const locked = sideLocked();
    root.querySelectorAll(".side-seg button").forEach((b) => { b.setAttribute("aria-pressed", String(b.dataset.side === (over ? sidePref : me))); b.disabled = locked; });
    // 2 Player clock: pick it before the first move; after that it's locked until New game
    // 2 Player clock: Pause / Resume next to Resign (tano); no moves while paused
    const pb = root.querySelector('[data-act="pause"]');
    pb.hidden = !(mode === "duo" && duoClk && duoClk.at && !over);
    { const pz = !!(duoClk && duoClk.paused), k = pz ? "r" : "p";
      if (pb.dataset.ic !== k) { pb.dataset.ic = k; pb.querySelector(".t").innerHTML = pz ? PLAY_ICON : PAUSE_ICON; pb.setAttribute("aria-label", pz ? "Resume clock" : "Pause clock"); pb.title = pz ? "Resume" : "Pause"; } }
    { const cur = duoClk ? duoClk.tc : "off", can = !(h > 0 && !over), hd = root.querySelector(".dc-head"), sub = root.querySelector(".dc-sub");
      hd.querySelector(".v").textContent = DUO_CLOCK_NAME[cur];
      hd.disabled = !can; hd.setAttribute("aria-expanded", String(can && dcOpen)); sub.hidden = !(can && dcOpen);
      sub.querySelectorAll("[data-dtc]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dtc === cur)));
      if (!sub.hidden) {
        centreCaps(sub.querySelectorAll("[data-dtc]"));   // bracket ends on the first and last option, a stem to each one between
        const os = [...sub.querySelectorAll("[data-dtc]")], mid = (b) => b.offsetTop + b.offsetHeight / 2, f = os[0], l = os[os.length - 1];
        sub.style.setProperty("--bt", mid(f) + "px"); sub.style.setProperty("--bb", (sub.clientHeight - mid(l)) + "px");
        sub.style.setProperty("--st", os.slice(1, -1).map((b) => `linear-gradient(var(--btn-line), var(--btn-line)) 0 ${Math.round(mid(b) - mid(f) - 1)}px / 100% 1px no-repeat`).join(",")); } }
    tickDuo();
  }
  // 2 Player clock: ticks the White / Black times; running out loses (a draw if the other side can't mate)
  const fmtClk = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
  function tickDuo() {
    clearTimeout(duoClkT);
    const on = mode === "duo" && !!duoClk;
    root.querySelectorAll(".caps .clk").forEach((e) => { e.hidden = !on; });
    if (!on) return;
    const now = Date.now(), run = !over && duoClk.at && !duoClk.paused ? chess.turn() : null;
    if (run && duoClk.left[run] - (now - duoClk.at) <= 0) {
      duoClk.left[run] = 0;
      const win = run === "w" ? "b" : "w", name = (c) => (c === "w" ? "White" : "Black");
      // the side with time left needs mating material, or it's a draw
      let mat = 0;
      for (const row of chess.board()) for (const p of row) if (p && p.color === win && p.type !== "k") mat += p.type === "n" || p.type === "b" ? 1 : 2;
      over = mat >= 2 ? { text: `${name(run)} ran out of time`, sub: `${name(win)} wins. Good game.`, result: "duo" } : { text: "Draw. Time ran out", sub: `${name(win)} can't checkmate with what's left.`, result: "draw" };
      track("tanobot_end", { result: "time", moves: chess.history().length });
      selected = null; save(); render(false); refreshStatus();
      return;
    }
    root.querySelectorAll(".caps .clk").forEach((e) => {
      const k = e.dataset.c, left = duoClk.left[k] - (k === run ? Math.max(0, now - duoClk.at) : 0);
      e.textContent = fmtClk(left);
      e.classList.toggle("run", k === run);
      e.classList.toggle("low", k === run && left < 30000);
    });
    if (run) duoClkT = setTimeout(tickDuo, 250);
  }
  const winCta = $(".win-cta");
  winCta.addEventListener("click", (e) => { const a = e.target.closest("a"); if (a) track("tanomate_win_contact", { via: "email", moves: chess.history().length }); });
  function refreshStatus() {
    const won = !!over && over.result === "win";
    winCta.hidden = !won;

    if (won) {
      const n = Math.ceil(chess.history().length / 2);
      winCta.querySelector(".mail").href = `mailto:${WIN_EMAIL}?subject=${encodeURIComponent("I beat TANOMATE")}&body=${encodeURIComponent(`Hey Chris, I just beat your chess bot in ${n} moves (${/resign/i.test(over.text) ? "resigned" : "checkmated"}).`)}`;
    }
    if (over) { status(over.text, won ? WIN_LINE : over.sub); dot.classList.remove("think"); }
    else if (mode === "duo") { const c = chess.turn() === "w" ? "White" : "Black"; const last = chess.history().slice(-1)[0];
      status(chess.inCheck() ? `Check. ${c} to move` : `${c} to move`, last ? `${c === "White" ? "Black" : "White"} played <b>${last}</b>.` : "2 Player. Pass the device after each move."); }
    else if (chess.turn() === me) status(chess.inCheck() ? "Check. Your move" : "Your move", lastQuip || sourceText(lastSource));
    updateButtons();
  }

  // ── game flow ──
  function checkOver() {
    if (over) return true;
    if (mode === "duo" && chess.isCheckmate()) {
      over = { text: `Checkmate. ${chess.turn() === "w" ? "Black" : "White"} wins`, sub: "Good game.", result: "duo" };
    } else if (chess.isCheckmate()) {
      const youWon = chess.turn() !== me;
      over = youWon ? { text: "Checkmate. You win", sub: "You beat tano. Screenshot it.", result: "win" }
                    : { text: "Checkmate. Tano wins", sub: quip("mated"), result: "loss" };
    } else if (chess.isDraw() || chess.isStalemate()) {
      const why = chess.isStalemate() ? "Stalemate" : chess.isThreefoldRepetition() ? "Draw by repetition" : chess.isInsufficientMaterial() ? "Draw. Not enough pieces" : "Draw";
      const rec = (BOOK && BOOK.record) || null;
      const pct = rec ? Math.max(1, Math.round((100 * rec.draws) / (rec.wins + rec.losses + rec.draws))) : 3;
      over = { text: why, sub: mode === "duo" ? "Good game." : `Nobody wins. Only ${pct}% of tano's real games end in a draw.`, result: "draw" };
    }
    if (over) { track("tanobot_end", { result: over.result, moves: chess.history().length }); save(); if (over.result === "win") celebrate(); }
    return !!over;
  }
  let celebrateT = 0;
  // shared win counter: each browser adds itself once; the server also caps one count per visitor every 6 hours
  const winCount = $(".win-count");
  let countShown = null, countReq = 0;
  function showCount(n, animate) {
    if (typeof n !== "number" || !isFinite(n) || n < 1) return;
    winCount.hidden = false;
    const text = WIN_COUNT_LABEL + n;
    if (animate && countShown !== n) scramble(winCount, text, 700); else winCount.textContent = text;
    countShown = n;
  }
  function loadCount(add) {
    let already = false;
    try { already = localStorage.getItem("tanomate-win-counted") === "1"; } catch (e) {}
    const post = add && !already;
    const id = ++countReq;   // the newest request wins (a win's POST beats an earlier GET)
    fetch(BASE + "/api/wins", { method: post ? "POST" : "GET" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || id !== countReq) return;
        if (post) { try { localStorage.setItem("tanomate-win-counted", "1"); } catch (e) {} }
        showCount(d.count, post);
      })
      .catch(() => {});
  }
  function celebrate() {
    countReq++; loadCount(true);
    const last = chess.history({ verbose: true }).filter((m) => m.color === me).pop();
    const sqEl = last && boardEl.querySelector(`.sq[data-sq="${last.to}"]`);
    const els = [dot, sqEl].filter(Boolean);
    els.forEach((el) => { el.classList.remove("win-glitch"); void el.offsetWidth; el.classList.add("win-glitch"); });
    clearTimeout(celebrateT);
    celebrateT = setTimeout(() => els.forEach((el) => el.classList.remove("win-glitch")), WIN_GLITCH_MS * WIN_GLITCH_TIMES + 100);
  }
  function afterMove(anim) {
    selected = null;
    if (mode === "duo" && duoClk) {   // charge whoever just moved (the first move only starts the clock), plus the increment
      const now = Date.now(), mover = chess.turn() === "w" ? "b" : "w";
      if (duoClk.at) duoClk.left[mover] = Math.max(0, duoClk.left[mover] - (now - duoClk.at)) + DUO_TC_MS[duoClk.tc][1];
      duoClk.at = now;
    }
    render(anim);
    save();
    if (mode === "duo") me = chess.turn();   // 2 Player: whoever's turn it is moves
    if (checkOver()) { refreshStatus(); return; }
    if (mode === "duo") {   // then the board turns to face them
      const g = gameId, ply = chess.history().length;
      setTimeout(() => { if (g === gameId && ply === chess.history().length && !over && mode === "duo") { orient = chess.turn(); render(false); save(); } }, DUO_FLIP_MS);
    }
    if (chess.turn() !== me) botTurn(); else refreshStatus();
  }
  function tryMove(from, to, promotion) {
    if (over || botBusy || chess.turn() !== me || (mode === "duo" && duoClk && duoClk.paused)) return false;
    const legal = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!legal.length) return false;
    if (legal.some((m) => m.promotion) && !promotion) { askPromotion(from, to); return true; }
    chess.move({ from, to, promotion: promotion || undefined });
    if (!started) { started = true; track("tanobot_start", { side: me, mode }); }
    afterMove(false);
    return true;
  }

  async function botTurn() {
    const id = gameId;
    botBusy = true; boardWrap.classList.add("busy"); dot.classList.add("think");
    status("Tano is thinking", sourceText(lastSource));
    updateButtons();
    const t0 = performance.now();
    let pick = null, src = null, grab = null, lines = [], youBlundered = false, youLost = null;
    try {
      if (!engine) engine = makeEngine();
      lines = await engine.analyse(chess.fen(), isMobile() ? DEPTH_MOBILE : DEPTH, MULTIPV);
      if (id !== gameId) return;
      if (lines.length) setEval(lines[0].cp);
      youLost = expectCp != null && lines.length ? moveLoss(lines[0].cp, expectCp) : null;   // how much your last move gave away
      youBlundered = youLost != null && youLost >= BLUNDER_LOSS && hungPiece(chess);
      // mate in sight: take it. Crushing: look deeper for a mate, else press with one of the strong moves
      let crush = false;
      if (lines.length && phaseOf(chess) === "endgame" && (lines[0].cp >= CRUSH_CP || (lines[0].cp >= BARE_CP && barePieces(chess)))) {
        let top = lines[0];
        if (top.cp < MATE_CP) {
          const deep = await engine.analyse(chess.fen(), isMobile() ? CRUSH_DEPTH_MOBILE : CRUSH_DEPTH, 1);
          if (id !== gameId) return;
          if (deep[0] && deep[0].cp >= MATE_CP) top = deep[0];
        }
        if (top.cp >= MATE_CP) {
          const mv = new Chess(chess.fen()).moves({ verbose: true }).find((m) => uciOf(m) === top.uci);
          if (mv) grab = mv.san;
        } else crush = true;
      }
      if (crush && !grab && Math.random() >= CRUSH_SLIP) grab = pressMove(chess, lines);   // the rest of the time: his usual human pick
      grab = grab || recapture(chess, lines) || freeGrab(chess, lines);
      const b = grab ? null : bookMove(chess, lines);
      if (grab) { pick = grab; src = { type: "engine", san: grab, loss: 0 }; }
      else if (b) { pick = b.san; src = { type: "book", san: b.san, n: b.n, total: b.total }; }
      else {
        // tano resigns lost positions about as often as he really does
        if (!resignDecided && lines.length && lines[0].cp <= RESIGN_CP) {
          resignDecided = true;
          if (Math.random() < ((BOOK && BOOK.resignRate) || 0.7)) {
            await sleep(rand(700, 1300)); if (id !== gameId) return;
            over = { text: "Tano resigned", sub: said.has("losing") ? "Told you. He'd rather not watch." : `He resigns ${Math.round(((BOOK && BOOK.resignRate) || 0.7) * 100)}% of the games he loses. Real stat.`, result: "win" };
            track("tanobot_end", { result: "win_resign", moves: chess.history().length });
            botBusy = false; boardWrap.classList.remove("busy"); save(); refreshStatus(); celebrate(); return;
          }
        }
        const h = humanMove(chess, lines);
        if (h) { pick = h.san; src = { type: "engine", san: h.san, loss: h.loss }; }
      }
    } catch (e) { console.warn("[tanobot]", e); }
    if (id !== gameId) return;
    if (!pick) { // fallback: any legal move, so the game never stalls
      const all = chess.moves(); pick = all[Math.floor(Math.random() * all.length)];
      src = { type: "engine", san: pick, loss: 0 };
    }
    const min = src.type === "book" ? THINK_MS[0] : rand(THINK_MS[0], THINK_MS[1]);
    const wait = min - (performance.now() - t0);
    if (wait > 0) await sleep(wait);
    if (id !== gameId) return;
    const plyBefore = chess.history().length, wasCheck = chess.inCheck();
    const prev = chess.history({ verbose: true }).pop();   // your last move
    const before = chess.history(), prevSrc = lastSource;
    const seenN = BOOK && BOOK.seen && BOOK.seen[fen4(chess.fen())];
    const mv = chess.move(pick);
    lastSource = src;
    // pick a line of trash talk for this moment (or none)
    lastQuip = "";
    const mine = mv && lines.find((l) => l.uci === uciOf(mv));
    expectCp = mine ? mine.cp : null;
    setEval(expectCp);
    if (mv) {
      const castled = /^O-O/.test(mv.san);
      const youCanTake = mv.piece === "p" && chess.moves({ verbose: true }).some((m) => m.to === mv.to && m.captured);
      src.hung = src.type === "engine" && src.loss >= 20 && hungPiece(chess);   // a real hung piece, not just a worse move
      // material Tano actually comes out ahead over your move + his reply (a trade or recapture nets ~0, so no gloating)
      const netGain = (mv.captured ? VALUE[mv.captured] : 0) - (prev && prev.captured ? VALUE[prev.captured] : 0);
      // and the engine agrees your move was a real mistake (a good sacrifice doesn't get mocked).
      // Winning your queen for a rook or less always counts, even when Tano set it up a move earlier.
      const realGift = netGain >= 2 && (youLost == null || youLost >= BLUNDER_LOSS);
      if (mv.captured === "q" && (realGift || netGain >= 4)) lastQuip = quip("queen");
      else if (grab && mv.captured && realGift) lastQuip = quip("hang", mv.captured);
      else if (youBlundered) lastQuip = quip("youBlundered");
      else if (prev && prev.piece === "p" && "ah".includes(prev.from[0]) && !prev.captured && plyBefore <= 4 && !said.has("rookPawn")) { lastQuip = quip("rookPawn"); said.add("rookPawn"); }
      else if (me === "b" && mv.san === "c3" && before.join(" ") === "e4 e5 d4 exd4") lastQuip = quip("danish");
      else if (me === "w" && mv.san === "e5" && before.join(" ") === "d4") lastQuip = quip("englund");
      else if (me === "w" && before[0] === "d4" && (mv.san === "g6" || mv.san === "Bg7") && plyBefore < 10 && !said.has("kid")) { lastQuip = quip("kid"); said.add("kid"); }
      else if (gambitSq && prev && prev.to === gambitSq && prev.captured === "p") lastQuip = quip("gambitTaken");
      else if (src.hung) lastQuip = quip("blunder");
      else if (mv.piece === "k" && !castled && !wasCheck && plyBefore < BOOK_PLIES) lastQuip = quip("kingWalk", null, mv.san);
      else if (castled) lastQuip = quip("castle");
      else if (src.type === "book" && plyBefore < 10 && youCanTake) lastQuip = quip("gambit");
      else if (src.type === "book" && seenN && plyBefore >= 2 && !said.has("seenIt")) { lastQuip = quip("seenIt", null, null, seenN); if (lastQuip) said.add("seenIt"); }
      else if (src.type !== "book" && prevSrc && prevSrc.type === "book" && !said.has("outOfBook")) { said.add("outOfBook"); lastQuip = quip("outOfBook"); }
      else if (prev && prev.captured && VALUE[prev.captured] >= 3 && !mv.captured) lastQuip = quip("youTook");
      gambitSq = src.type === "book" && plyBefore < 10 && youCanTake ? mv.to : null;
      if (!lastQuip && chess.inCheck() && !chess.isCheckmate()) lastQuip = quip("check");
      const h = chess.history().length;
      if (!lastQuip && expectCp != null && expectCp <= -300 && phaseOf(chess) === "endgame" && !said.has("losing")) {
        lastQuip = quip("losing"); if (lastQuip) said.add("losing");
      }
      if (!lastQuip && expectCp != null && expectCp >= CRUSHING_CP && h > 10 && !said.has("crushing")) {
        lastQuip = quip("crushing"); if (lastQuip) said.add("crushing");
      }
      if (!lastQuip && h <= 6 && chess.history()[0] === "e4" && me === "b" && !said.has("e4")) {
        lastQuip = quip("e4"); if (lastQuip) said.add("e4");
      }
      if (!lastQuip && h > 6) {
        const q = quip("quiet");
        if (q && !said.has(q)) { lastQuip = q; said.add(q); }
      }
    }
    botBusy = false; boardWrap.classList.remove("busy"); dot.classList.remove("think");
    afterMove(true);
  }

  function newGame() {
    if (mode === "four") { gameId++; botBusy = false; if (engine) engine.stop(); showMode(); save(); return; }   // 4 Player runs its own game
    gameId++; botBusy = false; boardWrap.classList.remove("busy"); dot.classList.remove("think");
    chess = new Chess(); over = null; selected = null; resignDecided = false; lastSource = null; started = false; undosLeft = UNDOS_PER_GAME; lastQuip = ""; expectCp = null; said = new Set(); gambitSq = null;
    me = mode === "duo" ? "w" : sidePref;
    duoClk = mode === "duo" ? freshDuoClk() : null;
    orient = me;
    lastMain = "";
    showMode();
    render(false); save();
    if (mode === "duo") { status("White to move", "2 Player. Pass the device after each move."); updateButtons(); }
    else if (me === "b") botTurn(); else { status("Your move", "You're White. Good luck."); updateButtons(); }
  }

  // ── promotion ──
  const promo = $(".promo"), promoRow = $(".promo .row");
  function askPromotion(from, to) {
    promoRow.innerHTML = "";
    for (const t of ["q", "r", "b", "n"]) {
      const b = document.createElement("button");
      b.setAttribute("aria-label", "Promote to " + NAMES[t]);
      b.innerHTML = `<div class="pc ${me}">${pieceSvg(me, t)}</div>`;
      b.onclick = () => { promo.hidden = true; tryMove(from, to, t); };
      promoRow.appendChild(b);
    }
    promo.hidden = false;
  }
  promo.addEventListener("click", (e) => { if (e.target === promo) { promo.hidden = true; selected = null; render(false); } });

  // ── input: tap-tap or drag ──
  let drag = null;
  function sqFromPoint(x, y) {
    const r = boardWrap.getBoundingClientRect();
    const fx = Math.floor(((x - r.left) / r.width) * 8), fy = Math.floor(((y - r.top) / r.height) * 8);
    if (fx < 0 || fx > 7 || fy < 0 || fy > 7) return null;
    return squareAt(fy * 8 + fx);
  }
  function ownPiece(sq) { const p = sq && chess.get(sq); return p && p.color === me; }
  boardWrap.addEventListener("pointerdown", (e) => {
    // 2 Player, paused: the first tap only resumes (tano)
    if (e.button === 0 && mode === "duo" && duoClk && duoClk.paused && !over) { root.querySelector('[data-act="pause"]').click(); return; }
    if (e.button !== 0 || over || botBusy || chess.turn() !== me || !promo.hidden || (mode === "duo" && duoClk && duoClk.paused)) return;
    const sq = sqFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    if (selected && selected !== sq && !ownPiece(sq)) { if (!tryMove(selected, sq)) { selected = null; render(false); } return; }
    if (!ownPiece(sq)) { if (selected) { selected = null; render(false); } return; }
    const wasSelected = selected === sq;
    selected = sq; render(false);
    const p = chess.get(sq);
    drag = { from: sq, x: e.clientX, y: e.clientY, moved: false, ghost: null, wasSelected, p, id: e.pointerId };
    boardWrap.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  boardWrap.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const r = boardWrap.getBoundingClientRect();
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      const g = document.createElement("div");
      g.className = "pc ghost " + drag.p.color;
      g.innerHTML = pieceSvg(drag.p.color, drag.p.type);
      boardWrap.appendChild(g); drag.ghost = g;
      squares.find((s) => s.dataset.sq === drag.from)?.querySelector(".pc")?.classList.add("lift");
    }
    drag.ghost.style.left = e.clientX - r.left + "px";
    drag.ghost.style.top = e.clientY - r.top + "px";
    const over = sqFromPoint(e.clientX, e.clientY);
    squares.forEach((s) => s.classList.toggle("over", s.dataset.sq === over && over !== drag.from));
  });
  function endDrag(e, cancel) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (d.ghost) d.ghost.remove();
    squares.forEach((s) => s.classList.remove("over"));
    const to = cancel ? null : sqFromPoint(e.clientX, e.clientY);
    if (d.moved) {
      if (!to || to === d.from || !tryMove(d.from, to)) render(false);
    } else if (d.wasSelected) { selected = null; render(false); }
  }
  boardWrap.addEventListener("pointerup", (e) => endDrag(e, false));
  boardWrap.addEventListener("pointercancel", (e) => endDrag(e, true));

  // ── buttons ──
  // MODE dropdown
  const sidePick = $(".side-pick"), modeTog = $(".mode-tog"), modeName = $(".mode-name");
  function showMode() {
    wrap.classList.toggle("duo", mode === "duo");
    wrap.classList.toggle("four", mode === "four");
    const md = MODES.find((m) => m[0] === mode);
    modeName.innerHTML = md[1] + (md[3] ? `<span class="tag">${md[3]}</span>` : "");
    if (mode === "four") startFour(); else stopFour();
    root.querySelector(".caps .me .who").textContent = mode === "duo" ? "White" : "You";
    root.querySelector(".caps .them .who").textContent = mode === "duo" ? "Black" : "Tano";
  }
  // 4 Player lives in its own file and only downloads the first time someone picks it
  let four = null, fourLoading = false, fourInvite = null;
  const inviteFromHash = () => (location.hash.match(/4p=([a-z0-9]{8})/) || [])[1] || null;
  function startFour() {
    if (four || fourLoading) return;
    fourLoading = true;
    import(new URL("./four-player.js" + new URL(import.meta.url).search, import.meta.url).href).then((m) => {
      fourLoading = false;
      if (mode !== "four" || four) return;
      four = m.mount({ root, wrap, boardCol: $(".board-col"), panel: $(".panel"), pieces: TANO_PIECES, capIcon, base: BASE, invite: fourInvite,
        boardMax: BOARD_MAX, sidePad: MOBILE_SIDE_PAD, phoneMax: PIXEL_PIECES_BELOW, flipMs: DUO_FLIP_MS, hatchTile: HATCH_TILE, hatchS: HATCH_DRIFT_S,
        checkS: CHECK_PULSE_S, small: SMALL_SIZE, btnBg: BTN_BG, btnFg: BTN_FG, mono: MONO_FONT, num: NUM_FONT, winMs: WIN_GLITCH_MS, winTimes: WIN_GLITCH_TIMES, killMs: KILL_FX_MS, api4p: API_4P, playBase: PLAY_4P, dot, twoColAt: TWO_COLUMN_AT, board4Max: BOARD4_MAX });
      fourInvite = null;
    }).catch((e) => { fourLoading = false; console.warn("[tanobot] 4 player didn't load", e); });
  }
  function stopFour() { if (four) { four.destroy(); four = null; } }
  // someone opened an invite link (tanodsgn.com/chess#4p=...) while already on the page
  window.addEventListener("hashchange", () => {
    const id = inviteFromHash(); if (!id) return;
    if (four) { four.join(id); return; }
    fourInvite = id;
    if (mode !== "four") { mode = "four"; newGame(); } else startFour();
  });
  // "Chess vs Bogeys" in the Bogey box (bogey-box.js): 4 Player reads the key and sets up the table
  const wantsMatch = () => { try { return !!sessionStorage.getItem("tano-bogeys-match"); } catch (e) { return false; } };
  window.addEventListener("tano-bogeys-match", () => {
    if (four) four.match(); else if (mode !== "four") { mode = "four"; newGame(); } else startFour();
  });
  const modeHead = $(".mode-head");
  modeHead.classList.add("bar");   // the whole Mode row is the button, on desktop and phones
  modeHead.addEventListener("click", (e) => { if (modeHead.classList.contains("bar") && !e.target.closest(".mode-tog")) modeTog.click(); });
  modeTog.addEventListener("click", () => {
    const open = !sidePick.classList.contains("open");
    sidePick.classList.toggle("open", open);
    modeTog.setAttribute("aria-expanded", String(open));
  });
  root.querySelector(".mode-list").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    sidePick.classList.remove("open"); modeTog.setAttribute("aria-expanded", "false");
    if (b.dataset.mode === mode) return;
    mode = b.dataset.mode;
    if (engine) engine.stop();
    newGame();
  });
  root.querySelector(".duo-clock").addEventListener("click", (e) => {
    const hd = e.target.closest(".dc-head");
    if (hd) { if (!hd.disabled) { dcOpen = !dcOpen; updateButtons(); } return; }
    const b = e.target.closest("[data-dtc]"); if (!b) return;
    if (chess.history().length && !over) return;
    duoTc = b.dataset.dtc; try { localStorage.setItem(DUO_CLOCK_KEY, duoTc); } catch (e2) {}
    dcOpen = false;   // a pick folds the clock menu shut (tano)
    newGame(); updateButtons();
  });
  root.querySelector(".side-seg").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (!b || b.disabled || sideLocked()) return;
    sidePref = b.dataset.side; save();
    if (engine) engine.stop();
    newGame();
  });
  root.querySelector(".row-btns").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === "new") newGame();
    if (act === "pause" && mode === "duo" && duoClk && duoClk.at && !over) {
      const now = Date.now(), c = chess.turn();
      if (duoClk.paused) { duoClk.paused = false; duoClk.at = now; status(`${c === "w" ? "White" : "Black"} to move`, "Clock running."); }
      else { duoClk.left[c] = Math.max(0, duoClk.left[c] - (now - duoClk.at)); duoClk.at = now; duoClk.paused = true; selected = null; render(false); status("Paused", "Tap the board to resume."); }
      save(); updateButtons(); return;
    }
    if (act === "flip") { orient = orient === "w" ? "b" : "w"; render(false); save(); }
    if (act === "undo") {   // one take-back per game (tano's rule), and none once the game is over
      if (over) return;
      if (mode === "duo") { selected = null; chess.undo(); if (!chess.history().length) duoClk = freshDuoClk(); else if (duoClk) { duoClk.at = Date.now(); duoClk.paused = false; } me = chess.turn(); orient = me; render(false); save(); refreshStatus(); return; }
      if (undosLeft < 1) return;
      undosLeft--;
      gameId++; botBusy = false; boardWrap.classList.remove("busy"); dot.classList.remove("think");
      if (engine) engine.stop();
      selected = null; lastSource = null; expectCp = null; gambitSq = null; lastQuip = quip("undo");
      chess.undo();
      if (chess.turn() !== me) chess.undo();
      render(false); save(); refreshStatus();
      if (chess.turn() !== me) botTurn();
    }
    if (act === "resign") {
      gameId++; botBusy = false; boardWrap.classList.remove("busy");
      let sub; do { sub = quip("youResign"); } while (said.has("losing") && RESIGN_STAT.test(sub));
      over = mode === "duo" ? { text: `${chess.turn() === "w" ? "White" : "Black"} resigned`, sub: "Good game.", result: "duo" } : { text: "You resigned", sub, result: "resign" };
      track("tanobot_end", { result: "resign", moves: chess.history().length });
      save(); refreshStatus();
    }
  });

  // ── intro text + stats ──
  function intro() {
    const lede = $(".lede"), stats = $(".stats"), foot = $(".foot");
    if (!BOOK) {
      lede.textContent = "Built from tano's chess.com games. Plays Chris's openings, instincts, and mistakes.";
      return;
    }
    lede.textContent = (`Built from ${BOOK.games} of tano's chess.com games. Plays Chris's openings, instincts, and mistakes.`);
    const r = BOOK.ratings || {};
    const cells = [["Rapid", r.rapid], ["Daily", r.daily], ["Blitz", r.blitz]].filter((c) => c[1]);
    const same = cells.map((c) => c[0]).join() === [...stats.querySelectorAll(".k")].map((k) => k.textContent).join();
    if (!same) stats.innerHTML = cells.map(([k]) => `<div class="stat"><div class="k">${k}</div><div class="v" data-v></div></div>`).join("");
    stats.querySelectorAll("[data-v]").forEach((el, i) => scramble(el, String(cells[i][1]), 700));
    const rec = BOOK.record || {};
    foot.querySelector(".record").textContent = `Real record ${rec.wins}W ${rec.losses}L ${rec.draws}D · Updated ${BOOK.built}`;
  }

  // ── start ──
  const resumed = restore();
  fourInvite = inviteFromHash();
  if (fourInvite || wantsMatch()) mode = "four";   // an invite link always opens 4 Player
  showMode();   // after restore(), so the label matches the saved game's mode (it used to show Tano for a resumed 2 Player game)
  render(false);
  updateButtons();
  loadCount(false);   // "Visitors who've beaten Chris" line above the record (hidden until the first win)
  fetch(BASE + "/chess/tano-book.json?v=20261129").then((r) => r.json()).then((b) => { BOOK = b; intro(); })
    .catch(() => { intro(); })
    .finally(() => {
      if (mode === "four") { booted = true; return; }   // 4 Player runs its own game; don't wake the bot
      if (over) refreshStatus();
      else if (resumed && chess.history().length) { started = true; chess.turn() === me ? refreshStatus() : botTurn(); }
      else newGame();
      booted = true;
    });
  // warm the engine up while the visitor reads, so the first move out of book is quick
  setTimeout(() => { if (!engine) engine = makeEngine(); }, 1500);

  return host;
}

// ── mount: Cargo swaps pages without reloading, so keep checking ───────────
let hostEl = null;
export function mount(base) {
  const place = () => {
    const m = document.querySelector("[data-tano-chess]");
    if (!m) return;
    if (!hostEl) hostEl = boot(base);
    if (hostEl.parentNode !== m) m.appendChild(hostEl);
  };
  place();
  let q = false;
  new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; place(); }); })
    .observe(document.body, { childList: true, subtree: true });
}

