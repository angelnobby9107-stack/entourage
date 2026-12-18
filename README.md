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
   - AI is **optional**. Pick ONE of (or none, see "Free pitch judging" below):
     `GEMINI_API_KEY` (free, Google AI Studio) | `GROQ_API_KEY` (free, Groq) | `ANTHROPIC_API_KEY` (paid).
   - Optional model overrides: `GEMINI_MODEL`, `GROQ_MODEL`, `CLAUDE_MODEL`.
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

## Free pitch judging (Round 8) and the AI Vizier
1. **No setup (default):** with no AI key, pitches are scored automatically by a built-in rubric
   (customer, revenue model, numbers, risk, length: 2 points each, out of 10). The comment shows
   which items were found. The host can still adjust any score with the +/- buttons.
2. **Free AI:** add `GEMINI_API_KEY` (aistudio.google.com > Get API key) or `GROQ_API_KEY`
   (console.groq.com > API Keys) in Render > Environment. Free tiers have rate limits and
   terms that can change, so check them and test before the event. If a call fails, the game falls
   back to the rubric automatically.
3. **Paid AI:** `ANTHROPIC_API_KEY`.

## Security model
- The host panel only opens for someone who entered the correct `HOST_KEY` (checked by the server,
  not just hidden in the page). Typing `#host` in the address bar does nothing for players.
- Players only receive their own score and results. Standings, other teams' answers and the AI recap go to the host only.

## Music
Music starts automatically on the host screen after the host logs in (browsers require a click first,
so the Create/Resume button counts). Players get a round music button (bottom-right), off by default.

## Good to know
- Teams can only write their own answers; only the host can change the game state.
- Team answers are sent to the host only (other teams cannot see them).
- Games live in server memory. If the server restarts, the host browser restores state; if the
  host's browser is also closed, the game is lost. Add a database later if you need history.
- The question answers are still part of the page code, so a determined student could read them
  with "view source". For a casual college fest this is fine; to harden it, move the question
  bank and scoring to the server.
