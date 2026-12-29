import { z } from 'zod';
import type { Card } from './cards';

export const MAX_SEATS = 6;
export const STARTING_STACK = 1000;
export const SMALL_BLIND = 5;
export const BIG_BLIND = 10;
export const TURN_MS = 15_000;
export const CHAT_MAX = 200;

export const AVATARS = ['fox', 'wolf', 'lion', 'tiger', 'bear', 'panda', 'owl', 'eagle', 'shark', 'octopus', 'dragon', 'unicorn'] as const;
export type Avatar = (typeof AVATARS)[number];
export const EMOJIS = ['👍', '😂', '😮', '😢', '😡', '🔥', '❤️', '👏'] as const;
export const STICKERS = ['nice-hand', 'bluff', 'all-in', 'good-game', 'unlucky', 'thinking'] as const;
export type Sticker = (typeof STICKERS)[number];

// ---- client → server --------------------------------------------------------

export const nicknameSchema = z
  .string()
  .transform((s) => s.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(2, 'Nickname needs at least 2 characters').max(16, 'Nickname can have at most 16 characters'));
const profile = { nickname: nicknameSchema, avatar: z.enum(AVATARS) };

export const schemas = {
  hello: z.object({ token: z.string().max(128).optional(), takeover: z.boolean(), ...profile }),
  profile: z.object(profile),
  'room:create': z.object({}),
  'room:join': z.object({ code: z.string().max(12).transform((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')) }),
  'room:leave': z.object({}),
  'game:start': z.object({}),
  'game:action': z.object({
    turnId: z.number().int(),
    type: z.enum(['fold', 'check', 'call', 'raise', 'allin']),
    amount: z.number().int().positive().max(1_000_000).optional(),
  }),
  'chat:send': z.object({
    text: z.string().max(1000)
      .transform((s) => s.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').trim())
      .pipe(z.string().min(1, 'Message is empty').max(CHAT_MAX, `Messages can have at most ${CHAT_MAX} characters`)),
  }),
  'chat:react': z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('emoji'), id: z.enum(EMOJIS) }),
    z.object({ kind: z.literal('sticker'), id: z.enum(STICKERS) }),
  ]),
} as const;
export type ClientEvent = keyof typeof schemas;
export type Payload<E extends ClientEvent> = z.input<(typeof schemas)[E]>;
export type ActionType = z.infer<(typeof schemas)['game:action']>['type'];

export interface PlayerStats {
  handsPlayed: number; handsWon: number; showdownsWon: number; allIns: number; rebuys: number; biggestPot: number; netChips: number;
}
export interface Replies {
  hello: { token: string; playerId: string; roomCode: string | null; stats: PlayerStats };
  profile: object;
  'room:create': { code: string };
  'room:join': { code: string };
  'room:leave': { stats: PlayerStats };
  'game:start': object;
  'game:action': object;
  'chat:send': object;
  'chat:react': object;
}
export type Ack<T> = ({ ok: true } & T) | { ok: false; error: string };

// ---- server → client --------------------------------------------------------

export type Phase = 'waiting' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | 'result';
export type PlayerStatus = 'waiting' | 'playing' | 'folded' | 'allin' | 'spectating' | 'disconnected';

export interface SeatView {
  seat: number;
  playerId: string;
  nickname: string;
  avatar: Avatar;
  chips: number;
  bet: number;
  status: PlayerStatus;
  connected: boolean;
  isHost: boolean;
  /** Holds live cards in the current hand (false once folded). */
  inHand: boolean;
  /** Was dealt cards this hand. */
  dealt: boolean;
  /** Present only for the viewer's own cards, or for everyone's live cards at showdown. */
  cards: Card[] | null;
  handName: string | null;
  lastAction: string | null;
}

export interface LegalActions {
  canCheck: boolean;
  /** Chips needed to call, 0 when there is nothing to call. */
  callAmount: number;
  /** Raise bounds as "total bet this street", or null when raising is not allowed. */
  minRaiseTo: number | null;
  maxRaiseTo: number | null;
  canAllIn: boolean;
}

export interface TurnView {
  turnId: number;
  seat: number;
  remainingMs: number;
  /** Only for the player whose turn it is. */
  legal: LegalActions | null;
}

export interface WinnerView { seat: number; amount: number; handName: string | null; cards: Card[] }

export interface RoomView {
  code: string;
  phase: Phase;
  started: boolean;
  handNo: number;
  seats: (SeatView | null)[];
  mySeat: number;
  board: Card[];
  pots: number[];
  potTotal: number;
  dealerSeat: number | null;
  sbSeat: number | null;
  bbSeat: number | null;
  turn: TurnView | null;
  winners: WinnerView[] | null;
  canStart: boolean;
}

export type GameEvent =
  | { t: 'handStart' }
  | { t: 'deal'; seats: number[] }
  | { t: 'blind'; seat: number; amount: number }
  | { t: 'action'; seat: number; action: ActionType; amount: number; allIn: boolean; auto: boolean }
  | { t: 'refund'; seat: number; amount: number }
  | { t: 'collect' }
  | { t: 'board'; cards: Card[] }
  | { t: 'reveal'; seats: number[] }
  | { t: 'win'; winners: WinnerView[] }
  | { t: 'rebuy'; seats: number[] }
  | { t: 'join' | 'leave' | 'disconnect' | 'reconnect'; seat: number; nickname: string }
  | { t: 'host'; seat: number; nickname: string };

export interface RoomUpdate { view: RoomView; events: GameEvent[] }
export interface ChatMessage { id: number; playerId: string; nickname: string; avatar: Avatar; text: string; at: number }
export type Reaction = { seat: number } & ({ kind: 'emoji'; id: string } | { kind: 'sticker'; id: Sticker });

export interface ServerToClient {
  'room:update': (u: RoomUpdate) => void;
  'chat:message': (m: ChatMessage) => void;
  'chat:history': (m: ChatMessage[]) => void;
  'chat:reaction': (r: Reaction) => void;
  'session:replaced': () => void;
}
export type ClientToServer = { [E in ClientEvent]: (p: Payload<E>, ack: (r: Ack<Replies[E]>) => void) => void };
