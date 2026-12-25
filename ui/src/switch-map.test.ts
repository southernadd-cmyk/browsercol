import { describe, expect, it, vi } from 'vite-plus/test';
import { browseActions, describeBrowse, initialBrowse, splitRegion, type MapBrowse } from './switch-map';
import { cursor, initialView, reduce } from './view';
import type { MapView } from './tileset';

const size = { w: 7, h: 13 };
const at = (x: number, y: number): MapBrowse => ({ tile: [x, y], page: 'map', regions: [] });

function harness(state: MapBrowse, zoom = 1) {
  let current: MapBrowse | null = state;
  const zoomBy = vi.fn();
  const actions = () =>
    browseActions(
      size,
      current!,
      zoom,
      (s) => {
        current = s;
      },
      zoomBy,
    );
  return {
    get: () => current,
    actions,
    zoomBy,
    choose: (id: string) => {
      const a = actions().find((a) => a.id === id);
      expect(a?.enabled).toBe(true);
      a!.run();
    },
  };
}

describe('switch map navigation', () => {
  it('starts at the selected tile, and only inspects, never selects or moves an engine unit', () => {
    const v = {
      ...initialView,
      selected: [2, 3] as [number, number],
      active: { unit: 'unit:1', tile: [1, 1] as [number, number] },
    };
    expect(initialBrowse(size, v).tile).toEqual([1, 1]);
    expect(initialBrowse(size, { ...v, mode: 'terrain' }).tile).toEqual([2, 3]);
    const viewed = reduce(v, { k: 'inspect', at: [5, 7] });
    expect(cursor(viewed)).toEqual({ at: [5, 7], kind: 'tile' });
    expect(viewed.active).toBe(v.active);
    expect(viewed.selected).toBe(v.selected);
    expect(viewed.mode).toBe(v.mode);
    expect(cursor(reduce(viewed, { k: 'inspect', at: null }))).toEqual(cursor(v));
  });
  it('visits eight real neighbours on the staggered grid, with boundary choices disabled', () => {
    const h = harness(at(3, 3));
    h.choose('nearby');
    h.choose('map-N');
    expect(h.get()?.tile).toEqual([3, 1]);
    h.choose('diagonals');
    h.choose('map-NE');
    expect(h.get()?.tile).toEqual([4, 0]);
    expect(h.actions().find((a) => a.id === 'map-NE')?.enabled).toBe(false);
    h.choose('map-SW');
    expect(h.get()?.tile).toEqual([3, 1]);
    h.choose('map-back');
    h.choose('map-back');
    h.choose('map-back');
    expect(h.get()).toBeNull();
  });
  it('subdivides odd rectangles and thin strips exactly once per tile', () => {
    function visit(r: Parameters<typeof splitRegion>[0]): string[] {
      const parts = splitRegion(r);
      expect(parts.length).toBeLessThanOrEqual(4);
      return parts.length ? parts.flatMap((p) => visit(p.region)) : [`${r.x0},${r.y0}`];
    }
    const cells = visit({ x0: 0, x1: 6, y0: 0, y1: 12 });
    expect(cells.length).toBe(91);
    expect(new Set(cells).size).toBe(91);
    expect(cells).toContain('6,12');
    expect(visit({ x0: 2, x1: 2, y0: 0, y1: 4 }).length).toBe(5);
  });
  it('chooses a distant tile and restores the originating tile when backing out', () => {
    const h = harness(at(2, 3));
    h.choose('regions');
    h.choose('region-south-east');
    h.choose('map-back');
    h.choose('map-back');
    expect(h.get()).toEqual(at(2, 3));
    h.choose('regions');
    for (let i = 0; i < 10 && h.get()?.page === 'regions'; i++) {
      const choices = h.actions().filter((a) => a.id.startsWith('region-'));
      h.choose(choices.at(-1)!.id);
    }
    expect(h.get()).toEqual(at(6, 12));
    h.choose('map-zoom-out');
    expect(h.zoomBy).toHaveBeenCalledWith(-1);
    expect(
      harness(at(1, 1), 2)
        .actions()
        .find((a) => a.id === 'map-zoom-in')?.enabled,
    ).toBe(false);
  });
  it('describes known terrain and never exposes unexplored terrain or unseen units', () => {
    const m = {
      w: 3,
      h: 1,
      types: [{ id: 'grass', name: 'Grassland', land: true, forested: false }],
      tiles: 'A.A',
      seen: '100',
      owners: 'A.A',
      players: [{ name: 'French', rgb: 1 }],
      settlements: [],
      units: [{ x: 2, y: 0, stack: 4 }],
    } as unknown as MapView;
    expect(describeBrowse(m, at(0, 0))).toContain('Grassland');
    expect(describeBrowse(m, at(0, 0))).toContain('Owned by French');
    expect(describeBrowse(m, at(1, 0))).toBe('Column 2, row 1: Unexplored.');
    expect(describeBrowse(m, at(2, 0))).toContain('Out of sight');
    expect(describeBrowse(m, at(2, 0))).not.toContain('units visible');
  });
});
