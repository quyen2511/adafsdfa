import { randomInt } from 'node:crypto';
import { type Card, FULL_DECK } from '@poker/shared';

/** Fisher-Yates driven by the operating system's CSPRNG. randomInt has no modulo bias. */
export function shuffledDeck(): Card[] {
  const deck = [...FULL_DECK];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}
