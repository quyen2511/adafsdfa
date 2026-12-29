/** Cards are two characters: rank then suit, e.g. "As", "Td", "2c". */
export const RANKS = '23456789TJQKA';
export const SUITS = 'cdhs';
export type Card = string;

export const FULL_DECK: readonly Card[] = [...SUITS].flatMap((s) => [...RANKS].map((r) => r + s));
export const rankOf = (c: Card) => RANKS.indexOf(c[0]!) + 2;
