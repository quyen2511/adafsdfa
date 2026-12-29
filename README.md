# Hold'em Table

Private six-seat no-limit Texas Hold'em in the browser, on a realistic 3D table. Real players only, free virtual chips.

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer. Nothing else.

```bash
npm install
npm run build
npm start
```

Open <http://localhost:3001>. One process serves both the page and the game.

**Try it alone:** open the address in two tabs. Each tab is a separate guest.

**Play with friends on the same Wi-Fi:** they open `http://<your computer's IP>:3001`.

**Play over the internet:** the server must be reachable. Either
- run a tunnel from your computer, for example `cloudflared tunnel --url http://localhost:3001`, and share the address it prints,
- put it on [Render](https://render.com) with the included `render.yaml` (push to a Git repository, then New › Blueprint). Free as written; the file says what to change to keep it always awake, or
- deploy the included `Dockerfile` to any host that runs containers and supports WebSockets. Run **one** instance, because live rooms are kept in memory.

Then create a room and press **Copy invite**.

## Develop

```bash
npm run dev         # page on http://localhost:5173 with live reload, server on 3001
npm run typecheck
npm test            # rules, evaluator, server
npm run build && npm run test:e2e   # plays real hands in three Chrome browsers
```

`npm test` also runs against PostgreSQL if `TEST_DATABASE_URL` is set. On a computer with a graphics card, `GPU=1 npm run test:e2e` is much faster.

## Configure

Copy `.env.example` to `.env`. SQLite is used by default and creates `data/poker.db`. Set `DATABASE_URL` to use PostgreSQL; tables are created on start. `docker compose up --build` runs the game with PostgreSQL.

## Layout

```
shared/   cards, hand evaluator, message types and validation (used by both sides)
server/   src/engine   rules: deck, betting, side pots (no I/O)
          src/room.ts  seats, host, turn clock, rebuy, per-player views
          src/gateway.ts  sockets, sessions, rate limits, chat
          src/db       SQLite and PostgreSQL
          test/
client/   src/scene    3D table, cards, chips, effects, camera
          src/ui       lobby, seats, action bar, chat, dialogs
          src/state    connection, store, event director
          src/audio    synthesised sound and music
e2e/      browser play test and screenshots
tools/    builds the card atlas
docs/DESIGN.md   architecture, schema, protocol, state machine, scene
```

## Good to know

- Restarting the server ends the rooms that are open. Profiles and statistics are kept.
- Guests are remembered by a token in the browser. Clearing site data makes a new guest.
- If the 3D view is slow, lower **Settings › Graphics quality**.

## Credits

Court card portraits: vector-playing-cards by Byron Knoll (public domain). Avatars and reactions: Fluent Emoji by Microsoft (MIT). Fonts: Figtree, Marcellus, DM Serif Display (OFL).
