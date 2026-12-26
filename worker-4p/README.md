# TANOMATE 4 Player online: Cloudflare version (LIVE from 2026-12-19)

Live at https://tanomate-4p.cdegaetadesign.workers.dev. The page uses it when `API_4P` in public/chess/tano-chess.js
is set to that address (set it to "" to go back to the Vercel function, api/4p.js + Redis).

- Same HTTP API as api/4p.js: `POST /api/4p?a=create`, `GET /api/4p?id&token&v&pv`, `POST /api/4p?a=<action>`.
- Plus `GET /api/4p/ws?id&token`: a WebSocket per player. Every change is pushed to everyone at once, so moves show up
  in about a tenth of a second instead of on the next 1.5s poll. An open socket also counts as "this player is here".
- One Durable Object per table (WebSocket hibernation: an idle table costs nothing). Alarms handle the timers: Away after
  12s, lobby seat freed after 30s, vote to kick timeout, table closes after 4h with nobody there.
- The table logic is lib/four-table.js and the rules are public/chess/four-rules.js, both shared with the Vercel function.

## Deploy
Workers Builds (connected 2026-12-18; root directory fixed to `worker-4p` the same night): repo tano-design/chess-bot, root directory `worker-4p`, deploy command
`npx wrangler deploy`. Every merge to main redeploys it.

Bogeys (bot players) move from the same alarm: public/chess/bogey-bot.js searches to a fixed node count, well inside the
Durable Object CPU limit. They only play while a person is at the table.

Local: `npm i && npx wrangler dev`, then in the page's console `localStorage.setItem("tanomate-4p-api", "http://127.0.0.1:8787")`.
Tests: `npm test`.
