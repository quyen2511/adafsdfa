import { expect, it } from 'vitest';
import { FULL_DECK, evaluate } from '@poker/shared';

it('classifies all 2,598,960 five-card hands with the known frequencies', () => {
  const n = Array<number>(10).fill(0), d = FULL_DECK;
  for (let a = 0; a < 48; a++) for (let b = a + 1; b < 49; b++) for (let c = b + 1; c < 50; c++)
    for (let e = c + 1; e < 51; e++) for (let f = e + 1; f < 52; f++) n[evaluate([d[a]!, d[b]!, d[c]!, d[e]!, d[f]!]).category]!++;
  expect(n).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 36, 4]);
}, 120_000);
