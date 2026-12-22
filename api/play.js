// Invite links for 4 Player online: https://<this app>/play?t=<table id>
// Message apps (iMessage, WhatsApp, Slack...) read the preview from this page's tags, so the link shows a chess board
// and says it's a chess invite (the Cargo page's own preview is the site-wide "Chris DeGaetano, designer" card).
// People who open it are sent straight on to the game on tanodsgn.com.
const HOME = "https://tanodsgn.com/chess";

export default function handler(req, res) {
  const q = new URL(req.url, "http://x").searchParams;
  const t = (q.get("t") || "").replace(/[^a-z0-9]/gi, "").slice(0, 16);
  // "to" lets a test page send people back to itself; only tanodsgn.com or a local test server
  let to = HOME;
  const want = q.get("to");
  if (want) { try { const u = new URL(want); if (/(^|\.)tanodsgn\.com$|^localhost$|^127\.0\.0\.1$/.test(u.hostname)) to = u.origin + u.pathname; } catch (e) {} }
  const dest = t ? `${to}#4p=${t}` : to;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const proto = req.headers["x-forwarded-proto"] || "https";
  const img = `${proto}://${host}/chess/share-4p.png?v=2`;   // bump when the picture changes: message apps cache it
  const title = "Join my 4 player chess table · TANOMATE";
  const desc = "You're invited to a game of 4 player chess. Tap to pick a color and take a seat.";
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="tanodsgn.com">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:url" content="${esc(dest)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img)}">
<meta http-equiv="refresh" content="0; url=${esc(dest)}">
<style>html{background:#191919;color:#eee;font:15px/1.4 Helvetica,Arial,sans-serif}a{color:#E68DF9}</style>
</head><body><p>Taking you to the table… <a href="${esc(dest)}">Open the game</a></p>
<script>location.replace(${JSON.stringify(dest).replace(/</g, "\\u003c")});</script></body></html>`);
}
