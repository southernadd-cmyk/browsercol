import { describe, expect, it } from 'vite-plus/test';
import { createScanner, scan } from './switchScanner.ts';

describe('switch scanner', () => {
  it('cycles manual choices through a neutral stop', () => {
    const initial = createScanner('manual', 2);
    const first = scan(initial, { type: 'space' }).state;
    expect(first.index).toBe(0);
    const second = scan(first, { type: 'space' }).state;
    expect(second.index).toBe(1);
    expect(scan(second, { type: 'space' }).state.index).toBe(-1);
    expect(scan(initial, { type: 'enter' }).selected).toBeNull();
    expect(scan(second, { type: 'enter' }).selected).toBe(1);
  });
  it('brakes auto scanning, selects the frozen choice and resumes', () => {
    const first = scan(createScanner('auto', 2), { type: 'tick' }).state;
    const braked = scan(first, { type: 'space' }).state;
    expect(braked.braked).toBe(true);
    expect(scan(braked, { type: 'tick' }).state).toEqual(braked);
    expect(scan(braked, { type: 'enter' }).selected).toBe(0);
    expect(scan(braked, { type: 'space' }).state.braked).toBe(false);
    const parked = scan(first, { type: 'park' }).state;
    const resumed = scan(parked, { type: 'enter' });
    expect(resumed.selected).toBeNull();
    expect(resumed.state.parked).toBe(false);
  });
  it('waits for speech and handles empty menus', () => {
    const speaking = scan(createScanner('auto', 1), { type: 'speech', active: true }).state;
    expect(scan(speaking, { type: 'tick' }).state.index).toBe(-1);
    expect(scan(speaking, { type: 'enter' }).selected).toBeNull();
    expect(scan(createScanner('manual', 0), { type: 'space' }).state.index).toBe(-1);
  });
});
