# Oasis Imperium: online multiplayer version

A real server for the game, so anyone can play from their own phone or laptop.
Host screen and team screens connect to the same room over WebSockets.

## What is in the box
- `server.js`: tiny Node server (one dependency, `ws`). Serves the game and runs the rooms.
- `public/index.html`: the game (host panel + team screens).
- `public/net.js`: connects the game to the server and shows the Join / Host screen.
- `render.yaml`: one-click Render blueprint.

## Deploy on Render
1. Push this folder to a new GitHub repo.
2. In Render: **New > Blueprint** (or **New > Web Service**), pick the repo.
   - Build command: `npm install`  |  Start command: `npm start`
3. Add environment variables:
   - `HOST_KEY` (required): the host password. Only people who know it can run a game.
   - `ANTHROPIC_API_KEY` (optional): turns on the AI Vizier recap and the AI pitch judge in Round 8.
   - `CLAUDE_MODEL` (optional): defaults to `claude-haiku-5-5`.
4. Deploy. Open `https://<your-app>.onrender.com`.

**Plan:** the free plan sleeps after ~15 minutes of no traffic and forgets running games.
Use the **Starter** plan on the day of the event. Run a single instance (do not scale to 2+).

## Running an event
1. Host opens the site, types the host key under **Host a game**, taps **Create / resume room**.
   A 4-letter room code appears (bottom-left badge). Tap it to copy the join link.
2. Teams open the link (or the site + code), tap **Join**, then pick their team.
3. Host runs the game from the panel. Everything syncs live.

If the server restarts mid-event, the host's browser re-creates the room with the same code
and restores the game state automatically; teams reconnect on their own.

## Run locally
```
npm install
HOST_KEY=secret npm start      # Windows PowerShell: $env:HOST_KEY="secret"; npm start
```
Open http://localhost:3000

## Good to know
- Teams can only write their own answers; only the host can change the game state.
- Team answers are sent to the host only (other teams cannot see them).
- Games live in server memory. If the server restarts, the host browser restores state; if the
  host's browser is also closed, the game is lost. Add a database later if you need history.
- The question answers are still part of the page code, so a determined student could read them
  with "view source". For a casual college fest this is fine; to harden it, move the question
  bank and scoring to the server.
