// The game's milestones for a player of the Switch Game Hub (BC15; the hub's docs/game-achievements.md). Each is sent
// as it happens in play, never for what a loaded save already holds. The hub knows who is playing, ignores repeats and
// lists them by site/hub.config.json. Outside the hub nothing is sent.
import { hubParent } from './switch-preferences';
import type { MapView, TileType } from './tileset';
import type { GuiEvents } from './webgui';

export type Award = 'first-landing' | 'first-colony' | 'five-colonies' | 'first-sale' | 'first-treaty' | 'first-father';

export function award(id: Award, target: Window = window): void {
  hubParent(target)?.postMessage({ type: 'hub-achievement-unlocked', achievementId: id }, target.location.origin);
}

type Colonies = { settlements: readonly Pick<MapView['settlements'][number], 'own'>[] };
const colonies = (m: Colonies) => m.settlements.filter((s) => s.own).length;

/** What a new map brings, against the one before it in the same game; nothing for the first. */
export function mapAwards(before: Colonies | null, now: Colonies): Award[] {
  if (!before) return [];
  const grewTo = (n: number) => colonies(before) < n && colonies(now) >= n;
  return [...(grewTo(1) ? ['first-colony' as const] : []), ...(grewTo(5) ? ['five-colonies' as const] : [])];
}

type Ground = Pick<MapView, 'w' | 'tiles'> & { types: readonly Pick<TileType, 'land'>[] };

/** Whether a step was from the sea onto land. */
export function landed(m: Ground, from: readonly [number, number], to: readonly [number, number]): boolean {
  const land = ([x, y]: readonly [number, number]) => m.types[m.tiles.charCodeAt(y * m.w + x) - 65]?.land;
  return land(from) === false && land(to) === true;
}

type Trades = { log: Pick<GuiEvents['europe']['log'], 'entries'> };
/** A sale's entry has the tax and the net after its price and total; a purchase's stops there. */
const sales = (e: Trades) => e.log.entries.filter((lines) => lines.length > 2).length;

export const sold = (before: Trades | null, now: Trades): boolean => before !== null && sales(now) > sales(before);

/** The game says it in words alone. In another language than English this one is not noticed. */
export const fatherJoined = (messages: readonly { text: string }[]): boolean =>
  messages.some((m) => /has joined the congress/i.test(m.text));
