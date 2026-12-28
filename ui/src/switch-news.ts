// What the switch panel says besides its choices (BC12): what the last order did, and whose turn it is, in sentences
// short enough to hear between presses. The game's own messages, such as how an attack went, are dialogs with a text.
import type { MapView } from './tileset';

type Tile = readonly [number, number];

export interface OrderResult {
  /** The order was to move, so staying put is worth saying. */
  moving: boolean;
  /** Where the unit went, when it did. */
  to: Tile | null;
}

export type Ground = Pick<MapView, 'w' | 'types' | 'tiles' | 'settlements'>;

export function orderNews(m: Ground, { moving, to }: OrderResult): string {
  if (!to) return moving ? 'Did not move.' : '';
  const [x, y] = to;
  const settlement = m.settlements.find((s) => s.x === x && s.y === y)?.name;
  if (settlement) return `Arrived at ${settlement}.`;
  const type = m.types[m.tiles.charCodeAt(y * m.w + x) - 65]?.name;
  return type ? `Moved to ${type}.` : 'Moved.';
}

export interface FrontFacts {
  ourTurn: boolean;
  news: string;
  unit: { label: string; status: string } | null;
}

export function frontSays({ ourTurn, news, unit }: FrontFacts): string {
  if (!ourTurn) return 'Other players are moving.';
  return [news, unit ? `${unit.label} · ${unit.status}` : 'No units left to move.'].filter(Boolean).join(' ');
}
