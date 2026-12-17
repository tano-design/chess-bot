# TANOMATE 4 Player online: Cloudflare version (NOT deployed)

> The live prototype runs on Vercel only (`api/4p.js` + Redis, the page polls every 1.5s).
> This folder is the ready-made Cloudflare Worker version (instant updates over WebSockets) for a later move.
> To switch: deploy this, then point the page's API at it and swap polling for the WebSocket client.

Game server for online 4 Player Teams. Runs on Cloudflare Workers (free plan) next to the Vercel site.
One Durable Object per game room keeps the moves and pushes them to every player over a WebSocket.

- `POST /games` makes a room and returns `{ id }`.
- `GET /games/:id/ws?token=...` joins it (token = a random id each browser keeps per game; it is the seat key).
- Messages in: `claim {seat}`, `move {from,to}`, `resign`, `rematch`. Out: `state`, `move`, `error`.
- Every move is checked with `src/rules.js` (same rules as the page). Rooms delete themselves after 7 days idle.

Prototype page: `public/chess/4p-online.html` (not linked from the site). Set `WORKER_URL` in it after the first deploy,
or open it with `?api=https://tanomate-4p.<your-subdomain>.workers.dev`.

## Deploy (one time)
1. Cloudflare dashboard > Workers & Pages > Create > Import a repository > tano-design/chess-bot.
2. Root directory: `worker-4p`. Build command: none. Deploy command: `npx wrangler deploy`.
3. Every push to main redeploys it.

Local: `npm i && npx wrangler dev`, then open the page with `?api=http://127.0.0.1:8787`. Tests: `npm test`.
