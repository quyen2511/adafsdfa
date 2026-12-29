import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { PlayerStats } from '@poker/shared';
import type { Driver, Statement } from './drivers';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL, avatar TEXT NOT NULL,
    created_at BIGINT NOT NULL, last_seen_at BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS player_stats (
    player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    hands_played INTEGER NOT NULL DEFAULT 0, hands_won INTEGER NOT NULL DEFAULT 0,
    showdowns_won INTEGER NOT NULL DEFAULT 0, all_ins INTEGER NOT NULL DEFAULT 0,
    rebuys INTEGER NOT NULL DEFAULT 0, biggest_pot INTEGER NOT NULL DEFAULT 0, net_chips INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS hands (
    id TEXT PRIMARY KEY, room_code TEXT NOT NULL, hand_no INTEGER NOT NULL, ended_at BIGINT NOT NULL,
    board TEXT NOT NULL, pot_total INTEGER NOT NULL, showdown INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS hand_players (
    hand_id TEXT NOT NULL REFERENCES hands(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    seat INTEGER NOT NULL, net INTEGER NOT NULL, folded INTEGER NOT NULL, hand_name TEXT,
    PRIMARY KEY (hand_id, player_id))`,
  'CREATE INDEX IF NOT EXISTS hand_players_by_player ON hand_players (player_id)',
];

export interface HandRecord {
  roomCode: string; handNo: number; board: string; potTotal: number; showdown: boolean;
  players: { playerId: string; seat: number; net: number; folded: boolean; won: number; allIn: boolean; rebuy: boolean; handName: string | null }[];
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export class Store {
  constructor(private readonly db: Driver) {}

  async init(): Promise<void> {
    await this.db.batch(SCHEMA.map((sql) => ({ sql })));
  }

  async findPlayer(token: string): Promise<string | null> {
    const [row] = await this.db.query('SELECT id FROM players WHERE token_hash = ?', [hash(token)]);
    return (row?.id as string | undefined) ?? null;
  }

  async createPlayer(nickname: string, avatar: string): Promise<{ id: string; token: string }> {
    const id = randomUUID();
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    await this.db.batch([
      { sql: 'INSERT INTO players (id, token_hash, nickname, avatar, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)', params: [id, hash(token), nickname, avatar, now, now] },
      { sql: 'INSERT INTO player_stats (player_id) VALUES (?)', params: [id] },
    ]);
    return { id, token };
  }

  async updateProfile(id: string, nickname: string, avatar: string): Promise<void> {
    await this.db.query('UPDATE players SET nickname = ?, avatar = ?, last_seen_at = ? WHERE id = ?', [nickname, avatar, Date.now(), id]);
  }

  async stats(id: string): Promise<PlayerStats> {
    const [r] = await this.db.query('SELECT * FROM player_stats WHERE player_id = ?', [id]);
    const n = (k: string) => Number(r?.[k] ?? 0);
    return {
      handsPlayed: n('hands_played'), handsWon: n('hands_won'), showdownsWon: n('showdowns_won'),
      allIns: n('all_ins'), rebuys: n('rebuys'), biggestPot: n('biggest_pot'), netChips: n('net_chips'),
    };
  }

  async recordHand(h: HandRecord): Promise<void> {
    const id = randomUUID();
    const statements: Statement[] = [{
      sql: 'INSERT INTO hands (id, room_code, hand_no, ended_at, board, pot_total, showdown) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [id, h.roomCode, h.handNo, Date.now(), h.board, h.potTotal, h.showdown ? 1 : 0],
    }];
    for (const p of h.players) {
      statements.push({
        sql: 'INSERT INTO hand_players (hand_id, player_id, seat, net, folded, hand_name) VALUES (?, ?, ?, ?, ?, ?)',
        params: [id, p.playerId, p.seat, p.net, p.folded ? 1 : 0, p.handName],
      }, {
        sql: `UPDATE player_stats SET hands_played = hands_played + 1, hands_won = hands_won + ?, showdowns_won = showdowns_won + ?,
              all_ins = all_ins + ?, rebuys = rebuys + ?, net_chips = net_chips + ?,
              biggest_pot = CASE WHEN biggest_pot < CAST(? AS INTEGER) THEN CAST(? AS INTEGER) ELSE biggest_pot END WHERE player_id = ?`,
        params: [p.won > 0 ? 1 : 0, p.won > 0 && h.showdown ? 1 : 0, p.allIn ? 1 : 0, p.rebuy ? 1 : 0, p.net, p.won, p.won, p.playerId],
      });
    }
    await this.db.batch(statements);
  }

  close() { return this.db.close(); }
}
