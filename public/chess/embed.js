/*  TANOMATE loader. Paste ONE line into Cargo (Site Settings → CSS / HTML → HTML, at the very end):
 *    <script src="https://YOUR-VERCEL-ADDRESS/chess/embed.js" defer></script>
 *  Then on the hidden page, in code view:  <div data-tano-chess></div>
 *  This file is tiny. The game itself only downloads on the page that has that div.
 *  It also loads the pinned Bogey box (bogeys/bogey-box.js in the tanodsgn.com repo), which shows on every page.
 */
(function () {
  if (window.__tanoChessLoader) return; // Cargo can re-run scripts between pages
  window.__tanoChessLoader = true;
  var src = new URL(document.currentScript.src);
  var base = src.origin;
  var BOGEYS = "https://tanodsgncom.vercel.app/bogeys/bogey-box.js"; // the box and Vector Intercept live in the tanodsgn.com repo
  var version = src.search; // e.g. embed.js?v=3 -> loads tano-chess.js?v=3, so a new number forces fresh files
  var loading = false;
  // the pinned Bogey box, on every page
  import(BOGEYS + version).then(function (m) { m.start(); })
    .catch(function (e) { console.warn("[bogeys] could not load", e); });
  function check() {
    if (loading || !document.querySelector("[data-tano-chess]")) return;
    loading = true;
    import(base + "/chess/tano-chess.js" + version).then(function (m) { m.mount(base); })
      .catch(function (e) { loading = false; console.warn("[tanobot] could not load", e); });
  }
  check();
  new MutationObserver(check).observe(document.documentElement, { childList: true, subtree: true });
})();
