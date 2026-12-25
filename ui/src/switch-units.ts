import { mapGrid, type Direction, type Tile } from './projection';
import type { MenuData } from './popup-menu';
import type { SwitchAction } from './switch-panel';
import type { ActiveUnit, MapView, PathStep } from './tileset';

export const samePosition = (a: Tile | null | undefined, b: Tile | null | undefined) =>
  !!a && !!b && a[0] === b[0] && a[1] === b[1];
export function canStep(unit: ActiveUnit | null, at: Tile | null | undefined) {
  return !!unit && !!at && !unit.moves.startsWith('0/');
}
const names: Record<Direction, string> = {
  N: 'North',
  NE: 'North-east',
  E: 'East',
  SE: 'South-east',
  S: 'South',
  SW: 'South-west',
  W: 'West',
  NW: 'North-west',
};

/** The same eight neighbours as MoveAction; the engine decides terrain legality, combat and other interactions. */
export function movementActions(
  map: MapView,
  at: Tile,
  diagonal: boolean,
  move: (d: Direction) => void,
): SwitchAction[] {
  return (diagonal ? (['NE', 'SE', 'SW', 'NW'] as const) : (['N', 'E', 'S', 'W'] as const)).map((direction) => {
    const [x, y] = mapGrid.neighbour(...at, direction);
    const enabled = x >= 0 && y >= 0 && x < map.w && y < map.h;
    const terrain = enabled ? (map.types[map.tiles.charCodeAt(y * map.w + x) - 65]?.name ?? 'Unexplored') : 'Map edge';
    return {
      id: 'move-' + direction,
      label: `${names[direction]} · ${terrain}`,
      enabled,
      run: () => {
        if (enabled) move(direction);
      },
    };
  });
}

/** The real tile menu already performs ownership/damage checks; do not offer other menu verbs or unseen units. */
export function unitChoices(menu: MenuData | null) {
  return menu?.entries.filter((e) => e.enabled && e.id.startsWith('select:')) ?? [];
}
export const UNITS_PER_PAGE = 4;
export function selectionActions(
  menu: MenuData | null,
  page: number,
  select: (id: string) => void,
  setPage: (page: number) => void,
): SwitchAction[] {
  const entries = unitChoices(menu);
  const start = page * UNITS_PER_PAGE;
  return [
    ...entries.slice(start, start + UNITS_PER_PAGE).map((e) => ({
      id: e.id,
      label: (e.indent ? 'Aboard: ' : '') + e.label,
      enabled: true,
      run: () => select(e.id),
    })),
    { id: 'units-prev', label: 'Previous units', enabled: page > 0, run: () => setPage(page - 1) },
    {
      id: 'units-next',
      label: 'More units',
      enabled: start + UNITS_PER_PAGE < entries.length,
      run: () => setPage(page + 1),
    },
  ];
}

/** A route is usable only if the actual path reaches the confirmed destination. */
export function routeArrival(path: PathStep[] | null, tile: Tile): number | null {
  const end = path?.at(-1);
  return end && end[0] === tile[0] && end[1] === tile[1] ? end[2] : null;
}
