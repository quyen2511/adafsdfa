# Design

## 1. Requirements in one page

- Browser game, 6-max no-limit Texas Hold'em, guests only, real people only, free virtual chips.
- 1,000 chip stacks, blinds fixed at 5/10, 15 second server-run turn clock, automatic rebuy.
- Private rooms by code. The host can only press Start. No kick, no lock.
- The server owns the deck, legal actions, pots and winners. Hole cards leave the server only to their owner until showdown.

## 2. Architecture

```
Browser (React + R3F)                       Node.js process
┌───────────────────────────┐   Socket.IO   ┌─────────────────────────────────────┐
│ Lobby / HUD (React, TW)   │  intents ───▶ │ gateway   validation (zod), rate caps│
│ zustand store             │               │ RoomManager  codes, seats, cleanup   │
│ 3D scene (three.js)       │ ◀─── views    │ Room      timers, host, rebuy, chat  │
│ WebAudio synth            │  + events     │ Hand      pure rules engine          │
└───────────────────────────┘               │ Store     SQLite (default)/Postgres  │
                                            └─────────────────────────────────────┘
```

- `shared/` card codes, constants, protocol types, zod schemas. Imported by both sides.
- `server/src/engine/` has no I/O and no clock, so rules are tested without sockets.
- Every change sends each viewer a **complete, personalised view** plus the list of events that led to it.
  Views make reconnecting trivial; events only drive animation and sound.
- Live rooms are held in memory by one process. Redis is not used. To run several processes,
  route each room code to one process (sticky routing) and add the Socket.IO Redis adapter.
  Restarting the server ends live rooms; profiles and statistics persist.

## 3. Database schema

| Table | Columns |
|---|---|
| `players` | `id` PK, `token_hash` unique, `nickname`, `avatar`, `created_at`, `last_seen_at` |
| `player_stats` | `player_id` PK/FK, `hands_played`, `hands_won`, `showdowns_won`, `all_ins`, `rebuys`, `biggest_pot`, `net_chips` |
| `hands` | `id` PK, `room_code`, `hand_no`, `ended_at`, `board`, `pot_total`, `showdown` |
| `hand_players` | (`hand_id`, `player_id`) PK, `seat`, `net`, `folded`, `hand_name` |

Only a SHA-256 hash of the guest token is stored. Hole cards are not stored.

## 4. Event protocol

Client to server. Every message is acknowledged with `{ok:true,…}` or `{ok:false,error}`.

| Event | Payload |
|---|---|
| `hello` | `{token?, takeover, nickname, avatar}` → `{token, playerId, roomCode, stats}` |
| `profile` | `{nickname, avatar}` |
| `room:create` | `{}` → `{code}` |
| `room:join` | `{code}` → `{code}` |
| `room:leave` | `{}` |
| `game:start` | `{}` (host only) |
| `game:action` | `{turnId, type: fold/check/call/raise/allin, amount?}` (`amount` = total bet to raise to) |
| `chat:send` | `{text}` |
| `chat:react` | `{kind: emoji/sticker, id}` |

Server to client.

| Event | Payload |
|---|---|
| `room:update` | `{view, events}` view is redacted per player |
| `chat:message`, `chat:history`, `chat:reaction` | chat traffic |
| `session:replaced` | this tab lost the session to another tab |

`turnId` changes on every decision. An action whose `turnId` is not current is rejected, so double
clicks, retries and late clicks can never act twice.

## 5. State machine

```
WAITING ──host starts, ≥2 connected──▶ PREFLOP ▶ FLOP ▶ TURN ▶ RIVER ▶ SHOWDOWN ▶ RESULT ─┐
   ▲                                      │        │      │       │                      │
   │                                      └────────┴──────┴───────┴─ all but one fold ──▶│
   └──────── fewer than 2 connected ◀──── rebuy to 1,000, rotate button ◀────────────────┘
                                              └── otherwise next hand starts by itself
```

Rules worth stating:

- The button moves to the next dealt-in seat, skipping empty ones. Heads-up, the button is the small blind,
  acts first before the flop and last after it. Going from three or more players to two, the button is
  adjusted so nobody posts the big blind twice in a row.
- Minimum raise is the last full bet or raise. An all-in below that does not reopen raising for players
  who already acted, unless short all-ins add up to a full raise.
- Unmatched chips are returned before pots are built. Odd chips go to the first winner left of the button.
- When a hand leaves someone with no chips, the result stays up 6.5 seconds longer for the penalty scene.
- When betting is over because players are all-in, the board runs out and hands are shown at showdown.
- A disconnected player keeps the seat. On their turn the normal clock runs, then check or fold.
  They are not dealt into later hands until they return. The seat is released after 5 minutes.
- Leaving mid-hand folds when the turn arrives; an all-in hand still plays out.

## 6. 3D scene

```
Canvas (ACES tone mapping, soft shadows)
├─ Environment: procedural light panels for reflections (no downloads)
├─ Lights: key (spot, shadows) · fill (cool) · rim (warm) · all-in spot
├─ Floor
├─ Table: wood base ▸ padded leather rail ▸ brass trim ▸ felt with printed line and logo ▸ cup holders
├─ Cards: 12 hole + 5 board, atlas texture, spring motion, lifted flips
├─ ChipField: one instanced mesh per denomination; piles and flights
├─ Dealer / SB / BB buttons
├─ Effects: all-in shockwave and embers, victory confetti and glow
├─ Penalty (own canvas over the table): each player who ran out of chips eats a poop behind their name
├─ CameraRig: near top-down, fits all six seats into the area the HUD leaves free
└─ Post: ambient occlusion, bloom, vignette, SMAA (by quality setting)
```

Player plates are HTML projected from 3D seat anchors, so text is always sharp.
