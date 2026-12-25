import { describe, expect, it, vi } from 'vite-plus/test';
import { canStep, movementActions, routeArrival, selectionActions, unitChoices } from './switch-units';
import type { ActiveUnit, MapView } from './tileset';
import type { MenuData } from './popup-menu';

const map = {
  w: 3,
  h: 3,
  tiles: 'A.AAAAAAA',
  types: [{ id: 'ocean', name: 'Ocean', land: false, forested: false }],
} as MapView;
const unit = (moves: string) => ({ id: 'unit:1', moves }) as ActiveUnit;
const menu: MenuData = {
  title: 'Tile',
  entries: [
    { id: 'select:unit:enemy', label: 'Foreign unit', enabled: false },
    { id: 'clear:unit:1', label: 'Clear orders', enabled: true },
    ...Array.from({ length: 6 }, (_, i) => ({
      id: `select:unit:${i}`,
      label: `Unit ${i}`,
      enabled: true,
      indent: i > 0,
    })),
  ],
};

describe('switch unit actions', () => {
  it('does not offer directional movement without a unit, tile or moves remaining', () => {
    expect(canStep(null, [1, 1])).toBe(false);
    expect(canStep(unit('2/3'), null)).toBe(false);
    expect(canStep(unit('0/3'), [1, 1])).toBe(false);
    expect(canStep(unit('(1/3) /3'), [1, 1])).toBe(true);
    expect(canStep(unit('2/3'), [1, 1])).toBe(true);
  });
  it('labels visible terrain, keeps unexplored tiles unknown, and skips edges', () => {
    const move = vi.fn();
    const choices = movementActions(map, [0, 0], false, move);
    expect(choices.find((a) => a.id === 'move-N')?.enabled).toBe(false);
    expect(choices.find((a) => a.id === 'move-W')?.enabled).toBe(false);
    expect(choices.find((a) => a.id === 'move-E')?.label).toBe('East · Unexplored');
    choices.find((a) => a.id === 'move-N')?.run();
    expect(move).not.toHaveBeenCalled();
    choices.find((a) => a.id === 'move-E')?.run();
    expect(move).toHaveBeenCalledExactlyOnceWith('E');
    const diagonal = movementActions(map, [1, 1], true, move);
    expect(diagonal.map((a) => a.id)).toEqual(['move-NE', 'move-SE', 'move-SW', 'move-NW']);
  });
  it('selects only enabled owned units from the real engine menu and pages stacks including cargo', () => {
    expect(unitChoices(menu).length).toBe(6);
    expect(unitChoices(null)).toEqual([]);
    const select = vi.fn();
    const setPage = vi.fn();
    const first = selectionActions(menu, 0, select, setPage);
    expect(first.filter((a) => a.id.startsWith('select:')).length).toBe(4);
    expect(first.find((a) => a.id === 'units-prev')?.enabled).toBe(false);
    expect(first.find((a) => a.id === 'units-next')?.enabled).toBe(true);
    first.find((a) => a.id === 'units-next')?.run();
    expect(setPage).toHaveBeenCalledWith(1);
    const second = selectionActions(menu, 1, select, setPage);
    expect(second.find((a) => a.id === 'select:unit:5')?.label).toBe('Aboard: Unit 5');
    second.find((a) => a.id === 'select:unit:5')?.run();
    expect(select).toHaveBeenCalledExactlyOnceWith('select:unit:5');
    expect(second.find((a) => a.id === 'units-next')?.enabled).toBe(false);
  });
  it('only confirms a real route that reaches the chosen tile', () => {
    expect(routeArrival(null, [1, 2])).toBeNull();
    expect(
      routeArrival(
        [
          [0, 0, 0],
          [1, 1, 1],
        ],
        [1, 2],
      ),
    ).toBeNull();
    expect(
      routeArrival(
        [
          [0, 0, 0],
          [1, 2, 0],
        ],
        [1, 2],
      ),
    ).toBe(0);
    expect(
      routeArrival(
        [
          [0, 0, 0],
          [1, 2, 2],
        ],
        [1, 2],
      ),
    ).toBe(2);
  });
});
