import { describe, expect, it, vi } from 'vite-plus/test';
import { menuActions, turnActions, type TurnFacts } from './switch-turn';

const run = {
  again: vi.fn(),
  move: vi.fn(),
  skip: vi.fn(),
  goTo: vi.fn(),
  orders: vi.fn(),
  end: vi.fn(),
  menu: vi.fn(),
};
const ready: TurnFacts = { ourTurn: true, unit: true, placed: true, canMove: true, canSkip: true, again: null };
/** What the scan stops at, in order: the first is one step from neutral. */
const stops = (facts: Partial<TurnFacts>) =>
  turnActions({ ...ready, ...facts }, run)
    .filter((a) => a.enabled)
    .map((a) => a.id);

describe('the first switch page of a turn', () => {
  it('puts moving and skipping a unit within three steps', () => {
    expect(stops({})).toEqual(['move-unit', 'skip', 'go-to', 'unit-orders', 'end', 'menu']);
    expect(stops({ again: 'North · Ocean' }).slice(0, 3)).toEqual(['keep-going', 'move-unit', 'skip']);
  });

  it('comes to End turn first with no unit left, and always offers it in our turn', () => {
    expect(stops({ unit: false, placed: false, canMove: false, canSkip: false })).toEqual(['end', 'menu']);
    expect(stops({ canMove: false })).toContain('end');
    expect(stops({ ourTurn: false, again: 'North · Ocean' })).toEqual([]);
  });

  it('keeps the rest behind Menu, with the last place only when there is one', () => {
    const go = vi.fn();
    const runs = { back: go, next: go, centre: go, lastPlace: go, map: go, europe: go, help: go, game: go };
    const ids = (lastPlace: boolean, unit = true) =>
      menuActions({ unit, europe: true, lastPlace }, runs)
        .filter((a) => a.enabled)
        .map((a) => a.id);
    expect(ids(false)).toEqual(['menu-back', 'next', 'map', 'europe', 'centre', 'game', 'help']);
    expect(ids(true)).toContain('last-place');
    expect(ids(false, false)).toEqual(['menu-back', 'map', 'europe', 'game', 'help']);
  });
});
