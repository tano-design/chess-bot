# TanoMATE

A chess bot that plays like me. Not like a grandmaster, like **me**: my openings, my habits, my blunders.

**Play it:** [tanodsgn.com/chess](https://tanodsgn.com/chess)

I built it as an easter egg for my portfolio site. It learned from 598 of my own games on chess.com (`itstano`), so if you beat it, you've beaten a reasonable impression of Chris DeGaetano.

## How it plays

- **Openings from memory.** For the first 10 moves it plays from an opening book built from my games, weighted toward my recent ones. That means the King's Indian as Black, 1.e4 as White, and the occasional Danish or Englund gambit.
- **Then it thinks like me.** After the opening, Stockfish suggests a range of candidate moves. The bot picks among them using my real mistake rate for each phase of the game (opening, middlegame, endgame). It makes about as many inaccuracies as I do, at about the moments I make them.
- **Mistakes graded fairly.** Every one of my moves was graded by Stockfish with the same yardstick the bot uses on itself, so its slips match mine phase by phase, including in decided positions where a "win chance" number hides sloppy play.
- **House rules.** It never plays obvious troll moves, like a knight on the rim or an early edge-pawn push. The only king walk it allows is the bongcloud; otherwise it castles like a responsible adult. It always takes back after a trade, and it almost always grabs free material.
- **It talks.** One-liners react to what actually happened on the board: a hung piece, a rook-pawn opening, a lost endgame. Some are real stats from my games, like the fact that I resign 73% of the games I lose.
- **No server, no cost.** Everything runs in the visitor's browser. Stockfish runs as WebAssembly in a background worker, and nothing is sent anywhere while you play.
- **Win counter.** Beat it and you're added to the "visitors who've beaten Chris" count. That's the only server call the bot makes: a tiny Vercel function backed by Redis, limited to one counted win per visitor every 6 hours.

## Other modes

The **Mode** bar under the intro switches between three ways to play:

- **Tano**: the bot described above.
- **2 Player**: two people on one device. The board turns to whoever is up, with an optional chess clock. When it's paused, the first tap on the board only resumes, so nobody moves by accident.
- **4 Player**: four people on a 14x14 board, online or on one screen. Described below.

## 4 Player

Four-player chess on the classic cross-shaped board (14x14 with the corners cut off). Pick **Teams** (partners sit across from each other, two kings per team) or **Free for all** (last player standing).

**Rules on the board.** A permanent ⓘ in the board's bottom-left corner opens a short rules card right over the board. It only covers what isn't obvious from normal chess (turn order, no en passant, where pawns promote, how players go out), and once you've picked a mode it only shows that one. Before a pick, an ⓘ by the title gives the one-line version.

### Online: one link, four phones

- **One invite link.** The host creates a table and shares a single `play.tanodsgn.com/play?t=…` link. Message apps show a preview card of the board with the Neon pieces, and the link lands people straight on the board.
- **Lobby.** The host is seated as soon as the table is made. Everyone else picks a free seat, anyone seated can **Switch** to another open color, and then they tap **Ready**. When all four are ready there's a 3, 2, 1 countdown, and a random player moves first. Players get random callsigns like `WRAITH-03` instead of typed names, and the host wears a pink crown.
- **Chess clocks.** The host picks Blitz 5+3, Rapid 10+5 (default), Classic 15+10 or no clock. The time shows in a compass ring in the board's corner that drains in the mover's color. Running out of time counts as resigning.
- **Teams rule.** If a player resigns, times out or gets kicked, only that player is out. Their pieces turn grey and anyone can take them, and their teammate plays on alone. A team loses when both players are out or the last one standing is mated. This is a deliberate change from chess.com's rules, so one dropped connection doesn't end the game for your partner.
- **Free for all.** A player who is mated, stalemated, resigns or loses their king is out, and their grey pieces stay on the board as blocks anyone can take. Last player left wins.
- **Draw offers.** Any player still in the game can offer a draw from the **⋯** menu on the seat list. Everyone else still playing has to accept within 20 seconds, with the clocks frozen while they decide. One offer per player per game.
- **Real life happens.** A player whose page goes quiet shows as Away. The other three can vote to kick (clocks pause during the vote), and after 2 minutes away the host can open the seat so someone else can take it over. Tables close after 4 hours with nobody there, and Rejoin only shows up if your last table is still live.
- **Game over.** A results card shows the winner and a live Rematch tally that needs all four votes. The host can also send everyone back to the lobby with the same seats and change the rules or clock.

### Bogeys: bot players

Short of four people? In an online lobby the host taps **Add Bogey** on any empty seat (up to three) and picks a level: **Rookie**, **Veteran** (default) or **Ace**. A Bogey can also take over mid-game from someone who left. On desktop, each one shows up on the board as a pink cursor with its callsign, which flies to its piece and carries it over.

Stockfish only knows 8x8 two-player chess, so Bogeys run on their own small engine ([`public/chess/bogey-bot.js`](public/chess/bogey-bot.js)): alpha-beta search a few turns ahead, with a position score whose weights were fitted to thousands of games the bot played against itself ([`tools/bogey-train`](tools/bogey-train/train.mjs)). No neural net and no API costs. Moves are computed on the game server.

### Local: one screen

Pass-and-play for four people on one device. The board turns (quick fade) to whoever is up, with an optional clock and a Pause button. As in 2 Player, tapping the paused board just resumes.

### Color themes

Six one-word themes, each with a Teams palette and a Free for all palette: **Standard, Signal, Hazard, Arctic, Neon, Ember.** No swatches: the picker is just the word and two small arrows in the board's empty bottom-right corner, mirroring the zoom buttons in the top-left. Online, the theme is picked before the table is created and stays locked for the game. Grey is never a theme color, because grey means a player is out.

### How online play works

- **Cloudflare Worker + Durable Objects.** Each table is its own Durable Object, and every player holds a WebSocket. A move is checked on the server and pushed to all four players in about a tenth of a second. Idle tables hibernate and cost nothing; alarms run the Away, kick-vote and table-expiry timers.
- **The server is the referee.** The rules (`four-rules.js`) and table logic (`lib/four-table.js`) are plain JavaScript shared by the browser, the Worker and a Vercel fallback (`api/4p.js` + Redis, polling), so the same code decides what's legal everywhere.
- **Light on the page.** The 4 Player code only downloads when someone picks 4 Player, so the bot stays fast for everyone else.
- **Tested.** `worker-4p` has rule tests plus a fuzz test that plays random games to the end and checks the rules never break.

## What's inside

| Path | What it is |
|---|---|
| `public/chess/tano-chess.js` | The board, the UI and the bot's move choice |
| `public/chess/tano-book.json` | The opening book and style stats built from my games |
| `public/chess/embed.js` | Drops the game into a page on my Cargo site |
| `public/chess/stockfish.*` | The Stockfish 19 chess engine (WebAssembly) |
| `api/wins.js` | The win counter |
| `public/chess/four-player.js` | 4 Player board, lobby, clocks and themes (loaded only when picked) |
| `public/chess/four-rules.js` | 4 Player rules (Teams and Free for all), shared by browser and server |
| `lib/four-table.js` | 4 Player table logic: seats, Ready, clocks, kick votes, rematch |
| `worker-4p/` | The Cloudflare Worker that runs online tables (see its README) |
| `api/4p.js` | Vercel fallback for online tables (polling + Redis) |
| `api/play.js` | Invite link page with the chess-board preview card |

## Design

- **Custom piece set.** I drew the pieces myself, from aviation hardware: mostly the rotor head assemblies of the RAH-66 Comanche and the AH-64 Apache. One heavy stroke weight, a shared base and two details at most per piece, so each one reads at 45 pixels.
- **Tactical board.** Drifting halftone on the dark squares, a hairline grid, corner-bracket reticles on the selected piece and capture targets, crosshairs for legal moves, and rows of captured pieces for each side. The eval bar is still there, hidden behind a small "EVAL +" toggle.
- **Matches the site.** Monument Grotesk and OCR-A type, the site's colors and glitch effects, and it follows the light/dark toggle (gunmetal and bone in dark mode).

## Credits

- [Stockfish](https://github.com/official-stockfish/Stockfish) 19 via [stockfish.js](https://github.com/nmrugg/stockfish.js), GPLv3 (see `public/chess/STOCKFISH-LICENSE.txt`)
- [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause

Full credits are in `public/chess/CREDITS.txt`.

Made by [Chris DeGaetano](https://tanodsgn.com), graphic and brand designer.
