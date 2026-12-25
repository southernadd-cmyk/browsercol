import { mapGrid, projection, type Direction, type Tile } from './projection';
import type { SwitchAction } from './switch-panel';
import type { MapView } from './tileset';
import { ZOOMS, type ViewState } from './view';

type Region = { x0: number; y0: number; x1: number; y1: number };
export type MapBrowse = {
  tile: Tile;
  page: 'map' | 'nearby' | 'diagonals' | 'regions';
  regions: Region[];
  origin?: Tile;
};
type Size = Pick<MapView, 'w' | 'h'>;
const within = (m: Size, [x, y]: Tile) => x >= 0 && y >= 0 && x < m.w && y < m.h;
const midpoint = (r: Region): Tile => [Math.floor((r.x0 + r.x1) / 2), Math.floor((r.y0 + r.y1) / 2)];
const single = (r: Region) => r.x0 === r.x1 && r.y0 === r.y1;

export function initialBrowse(m: Size, v: ViewState): MapBrowse {
  const position =
    (v.mode === 'terrain' ? (v.selected ?? v.active?.tile) : (v.active?.tile ?? v.selected)) ??
    projection.tileAt(m.w, m.h, ...v.centre);
  return {
    tile: position && within(m, position) ? position : [Math.floor(m.w / 2), Math.floor(m.h / 2)],
    page: 'map',
    regions: [],
  };
}

/** At most four non-overlapping choices; repeated subdivision reaches any tile without scanning the map. */
export function splitRegion(r: Region): { id: string; label: string; region: Region }[] {
  const [mx, my] = midpoint(r);
  const xs =
    r.x0 === r.x1
      ? [{ id: '', x0: r.x0, x1: r.x1 }]
      : [
          { id: 'west', x0: r.x0, x1: mx },
          { id: 'east', x0: mx + 1, x1: r.x1 },
        ];
  const ys =
    r.y0 === r.y1
      ? [{ id: '', y0: r.y0, y1: r.y1 }]
      : [
          { id: 'north', y0: r.y0, y1: my },
          { id: 'south', y0: my + 1, y1: r.y1 },
        ];
  if (single(r)) return [];
  return ys.flatMap(({ id: ns, ...y }) =>
    xs.map(({ id: ew, ...x }) => {
      const id = [ns, ew].filter(Boolean).join('-');
      const title = id[0]!.toUpperCase() + id.slice(1);
      return { id: 'region-' + id, label: title, region: { ...x, ...y } };
    }),
  );
}

const directions: Record<Direction, string> = {
  N: 'North',
  NE: 'North-east',
  E: 'East',
  SE: 'South-east',
  S: 'South',
  SW: 'South-west',
  W: 'West',
  NW: 'North-west',
};

export function browseActions(
  m: Size,
  state: MapBrowse,
  zoom: number,
  set: (s: MapBrowse | null) => void,
  zoomBy: (steps: number) => void,
): SwitchAction[] {
  const action = (id: string, label: string, run: () => void, enabled = true): SwitchAction => ({
    id,
    label,
    run,
    enabled,
  });
  const page = (p: MapBrowse['page']) => set({ ...state, page: p, regions: [] });
  const move = (d: Direction) => {
    const tile = mapGrid.neighbour(...state.tile, d);
    return action('map-' + d, directions[d], () => set({ ...state, tile }), within(m, tile));
  };
  const back = (run: () => void) => action('map-back', 'Back', run);
  switch (state.page) {
    case 'map':
      return [
        action('nearby', 'Nearby tiles', () => page('nearby')),
        action(
          'regions',
          'Choose map area',
          () => {
            const region = { x0: 0, y0: 0, x1: m.w - 1, y1: m.h - 1 };
            set({ tile: midpoint(region), page: 'regions', regions: [region], origin: state.tile });
          },
          m.w > 1 || m.h > 1,
        ),
        action('map-zoom-in', 'Zoom in', () => zoomBy(1), zoom < ZOOMS[ZOOMS.length - 1]),
        action('map-zoom-out', 'Zoom out', () => zoomBy(-1), zoom > ZOOMS[0]),
        back(() => set(null)),
      ];
    case 'nearby':
      return [
        ...(['N', 'E', 'S', 'W'] as const).map(move),
        action('diagonals', 'Diagonal directions', () => page('diagonals')),
        back(() => page('map')),
      ];
    case 'diagonals':
      return [...(['NE', 'SE', 'SW', 'NW'] as const).map(move), back(() => page('nearby'))];
    case 'regions': {
      const region = state.regions.at(-1)!;
      return [
        ...splitRegion(region).map(({ id, label, region: next }) =>
          action(id, label, () =>
            set(
              single(next)
                ? { tile: midpoint(next), page: 'map', regions: [] }
                : { ...state, tile: midpoint(next), page: 'regions', regions: [...state.regions, next] },
            ),
          ),
        ),
        back(() => {
          const regions = state.regions.slice(0, -1);
          if (regions.length) set({ ...state, regions, tile: midpoint(regions.at(-1)!) });
          else set({ tile: state.origin ?? state.tile, page: 'map', regions: [] });
        }),
      ];
    }
  }
}

/** Only describe the player-facing map snapshot. Never consult hidden engine data. */
export function describeBrowse(m: MapView, { tile: [x, y], page, regions }: MapBrowse): string {
  const i = y * m.w + x;
  const pos = `Column ${x + 1}, row ${y + 1}`;
  const area = regions.at(-1);
  if (page === 'regions' && area)
    return `Choose area: columns ${area.x0 + 1}–${area.x1 + 1}, rows ${area.y0 + 1}–${area.y1 + 1}.`;
  const type = m.types[m.tiles.charCodeAt(i) - 65];
  if (!type) return `${pos}: Unexplored.`;
  const owner = m.players[m.owners.charCodeAt(i) - 65]?.name;
  const region = m.regionNames?.[(m.regions?.charCodeAt(i) ?? 0) - 65];
  const settlement = m.settlements.find((s) => s.x === x && s.y === y)?.name;
  const unit = m.seen[i] === '1' ? m.units.find((u) => u.x === x && u.y === y) : undefined;
  return [
    pos + ': ' + type.name,
    region,
    owner && `Owned by ${owner}`,
    settlement,
    m.seen[i] !== '1' && 'Out of sight',
    unit && `${unit.stack} ${unit.stack === 1 ? 'unit' : 'units'} visible`,
  ]
    .filter(Boolean)
    .join(' · ');
}
