// Where a ship finds land to settle, for the scripts that play a new game (play.ts, switch-game.ts).
import type { MapView } from '../src/tileset.ts';

export type Tile = [number, number];

export interface Land {
  tile: Tile;
  dist: number;
  dir: Dir | null | undefined;
}

// FreeCol's Direction deltas on its staggered rows: [odd row, even row].
export const DIRECTIONS = {
  N: [
    [0, -2],
    [0, -2],
  ],
  NE: [
    [1, -1],
    [0, -1],
  ],
  E: [
    [1, 0],
    [1, 0],
  ],
  SE: [
    [1, 1],
    [0, 1],
  ],
  S: [
    [0, 2],
    [0, 2],
  ],
  SW: [
    [0, 1],
    [-1, 1],
  ],
  W: [
    [-1, 0],
    [-1, 0],
  ],
  NW: [
    [0, -1],
    [-1, -1],
  ],
};
export type Dir = keyof typeof DIRECTIONS;

export const WATER = /ocean|highSeas|lake/i;
// Land whose colony centre yields less food than a colonist eats (classic
// rules), where a lone founder starves on the next turn, or that cannot be
// settled at all.
export const BARREN = /arctic|desert|scrubForest|mountains/;
// The arctic is the only land with no work for a colonist: every other land
// has a production a colonist can make.
export const NO_WORK = /arctic/i;
// How much farther the ship may sail for land whose colony has a tile to
// work than for the nearest land, in tiles: only a short detour, as the ship
// has a budget of turns to find land, and the script puts the founder to
// work itself when the colony has a tile to work.
const MAX_DETOUR = 2;

export const neighbour = ([x, y]: Tile, d: Dir): Tile => {
  const [dx, dy] = DIRECTIONS[d][y % 2 ? 0 : 1];
  return [x + dx, y + dy];
};
export const same = (a: Tile | null | undefined, b: Tile | null | undefined) =>
  a && b && a[0] === b[0] && a[1] === b[1];
export const label = (tile: Tile | null | undefined) => (tile ? tile.join(',') : 'none');
export const at = (list: { x: number; y: number }[], tile: Tile) => list.some(({ x, y }) => same([x, y], tile));

/** The tile type id at a tile of a map view, null if unexplored or off the map. */
export function typeAt(m: MapView, [x, y]: Tile) {
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return null;
  const i = m.tiles.charCodeAt(y * m.w + x) - 65;
  return i >= 0 ? m.types[i].id : null;
}

/**
 * Whether the tile has a lost city rumour, as the map shows it when the tile
 * is seen: a rumour cannot be claimed, so a colony cannot work the tile.
 */
export const hasRumour = (m: MapView, t: Tile) =>
  m.items.some(([x, y, , , image]) => x === t[0] && y === t[1] && /lostCityRumour/.test(image));

/**
 * A tile the colony's colonists can work: land that is not the arctic (the
 * only land with no work for a colonist), and nobody's and empty, so that
 * the colony claims it when it is founded, and without a lost city rumour,
 * which cannot be claimed. FreeCol puts the founder to work on the best of
 * the colony's tiles, and in the town hall (which makes bells) when the
 * colony has none.
 */
export const isWorkable = (m: MapView, t: Tile) => {
  const type = typeAt(m, t);
  return (
    type &&
    !WATER.test(type) &&
    !NO_WORK.test(type) &&
    m.owners[t[1] * m.w + t[0]] === '.' &&
    !at(m.settlements, t) &&
    !at(m.units, t) &&
    !hasRumour(m, t)
  );
};

/**
 * Whether a colony founded on the tile would have a tile for its colonists
 * to work: FreeCol puts the founder in the town hall when it has none.
 */
export const hasWork = (m: MapView, t: Tile) =>
  (Object.keys(DIRECTIONS) as Dir[]).some((d) => isWorkable(m, neighbour(t, d)));

/**
 * Land to found on: explored, not water or barren, nobody's (so founding
 * needs no land claim), and with no settlement or unit on it.
 */
export const isFreeLand = (m: MapView, t: Tile) => {
  const type = typeAt(m, t);
  return (
    type &&
    !WATER.test(type) &&
    !BARREN.test(type) &&
    m.owners[t[1] * m.w + t[0]] === '.' &&
    !at(m.settlements, t) &&
    !at(m.units, t)
  );
};

/** Land that a nation owns: native land, which the script does not found on. */
export function ownedLand(m: MapView, t: Tile) {
  const type = typeAt(m, t);
  return Boolean(type) && !WATER.test(type!) && m.owners[t[1] * m.w + t[0]] !== '.';
}

/**
 * The free lands the ship can sail to, and how far they are: the land
 * beside the ship is one tile away, the land beside the sea tile next to it
 * two, and so on. The search follows the explored, empty sea only, as the
 * ship has seen no more of the map yet, and the direction is the first step
 * of the shortest route to the land.
 */
export function freeLands(m: MapView, ship: Tile, visited = new Set<string>()) {
  const dirs = Object.keys(DIRECTIONS) as Dir[];
  const lands = new Map<string, Land>();
  const first = new Map<string, Dir | null>([[label(ship), null]]);
  const dist = new Map([[label(ship), 0]]);
  const queue = [ship];
  let west: Tile | null = null;
  let coast: Tile | null = null;
  let frontier: Tile | null = null;
  const frontiers: { t: Tile; d: number }[] = [];
  const unexplored = ([x, y]: Tile) => x >= 0 && y >= 0 && x < m.w && y < m.h && !typeAt(m, [x, y]);
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    const d = dist.get(label(t))!;
    for (const dir of dirs) {
      const n = neighbour(t, dir);
      if (!isFreeLand(m, n)) continue;
      const key = label(n);
      if (!lands.has(key)) {
        lands.set(key, { tile: n, dist: d + 1, dir: d === 0 ? dir : first.get(label(t)) });
      }
    }
    // Sea the ship has not been on yet: it is where more of the map may come into sight, and standing on
    // the same two tiles over and over shows nothing new. The westmost one is nearest the unexplored west;
    // the first found of its column is the nearest to the ship. Sea beside native land is the coast to
    // follow, south as well as west, when no free land is in sight.
    if (i > 0 && !visited.has(label(t))) {
      if (!west || t[0] < west[0]) west = t;
      if (!coast && dirs.some((dir) => ownedLand(m, neighbour(t, dir)))) coast = t;
      // The frontier is sea beside unexplored tiles, where sailing shows more of the map. The westmost
      // frontier tile is the goal, the nearest of them (the search runs nearest first) when several share
      // a column. Plain westmost sea is no goal: at the west edge every tile ties and the ship crawls along
      // it, and nearest-frontier alone crawls along the edge of what the ship has already seen.
      if (dirs.some((dir) => unexplored(neighbour(t, dir)))) {
        frontiers.push({ t, d });
        if (!frontier || t[0] < frontier[0]) frontier = t;
      }
    }
    for (const dir of dirs) {
      const n = neighbour(t, dir);
      if (first.has(label(n)) || !WATER.test(typeAt(m, n) ?? '') || at(m.units, n) || at(m.settlements, n)) continue;
      first.set(label(n), first.get(label(t)) ?? dir);
      dist.set(label(n), d + 1);
      queue.push(n);
    }
  }
  // Once the westmost frontier is at the map's west edge, the west has been seen and every edge tile ties:
  // sail instead to the frontier with the most unexplored map around it, less its distance.
  if (frontier && frontier[0] <= 2) {
    const around = ({ t, d }: { t: Tile; d: number }) => {
      let n = 0;
      for (let y = t[1] - 4; y <= t[1] + 4; y++) for (let x = t[0] - 4; x <= t[0] + 4; x++) if (unexplored([x, y])) n++;
      return n - d / 2;
    };
    frontier = frontiers.reduce((a, b) => (around(b) > around(a) ? b : a)).t;
  }
  const sail = coast ?? frontier ?? west;
  return { lands, west: sail && { tile: sail, dir: first.get(label(sail)) } };
}

/**
 * The land the ship should sail to: the nearest free land, or, when one a
 * colony has a tile to work on lies at most MAX_DETOUR tiles farther, that
 * one, so that FreeCol puts the founder on a tile and not in the town hall.
 * The preference never costs more than the detour. When no land is in sight,
 * the ship sails for the westmost sea it knows, where more of the map comes
 * into sight.
 */
export function bestLand(
  m: MapView,
  ship: Tile,
  visited: Set<string>,
): { tile?: Tile; dist: number; dir: Dir | null | undefined } | null {
  const { lands, west } = freeLands(m, ship, visited);
  const all = [...lands.values()];
  if (!all.length) return west && { dir: west.dir, dist: Infinity };
  const nearest = all.reduce((a, b) => (b.dist < a.dist ? b : a));
  const good = all.filter((l) => l.dist <= nearest.dist + MAX_DETOUR && !hasRumour(m, l.tile) && hasWork(m, l.tile));
  return good.length ? good.reduce((a, b) => (b.dist < a.dist ? b : a)) : nearest;
}
