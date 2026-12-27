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
    expect(scan(createScanner('manual', 0), { type: 'space' }).state.index).toBe(-1);
  });
});

describe('presses while a label is spoken', () => {
  it('takes them at once and holds only the automatic step', () => {
    const lit = scan(createScanner('auto', 2), { type: 'tick' }).state;
    const auto = scan(lit, { type: 'speech', active: true }).state;
    expect(scan(auto, { type: 'tick' }).state.index).toBe(0);
    expect(scan(auto, { type: 'enter' }).selected).toBe(0);
    expect(scan(auto, { type: 'space' }).state.braked).toBe(true);
    const next = scan(createScanner('manual', 2), { type: 'space' }).state;
    const manual = scan(next, { type: 'speech', active: true }).state;
    expect(scan(manual, { type: 'space' }).state.index).toBe(1);
    expect(scan(manual, { type: 'enter' }).selected).toBe(0);
    const parked = scan(auto, { type: 'park' }).state;
    expect(scan(parked, { type: 'enter' })).toMatchObject({ selected: null, state: { parked: false } });
  });
});

describe('hub scanner preferences', () => {
  it('does not brake if the hub disabled Space Brake', () => {
    const start = createScanner('auto', 2, { spaceBrake: false, parking: 'off', loopsBeforeParking: 2 });
    const first = scan(start, { type: 'tick' }).state;
    expect(scan(first, { type: 'space' }).state).toBe(first);
  });
  it('parks after a selected choice or the configured number of completed loops and resumes neutrally', () => {
    const chosen = createScanner('auto', 1, { spaceBrake: true, parking: 'chosen', loopsBeforeParking: 2 });
    const selected = scan(scan(chosen, { type: 'tick' }).state, { type: 'enter' });
    expect(selected.selected).toBe(0);
    expect(selected.state.parked).toBe(true);
    expect(scan(selected.state, { type: 'enter' }).selected).toBeNull();
    let loop = createScanner('auto', 1, { spaceBrake: true, parking: 'auto', loopsBeforeParking: 2 });
    for (let i = 0; i < 3; i++) loop = scan(loop, { type: 'tick' }).state;
    expect(loop.parked).toBe(false);
    loop = scan(loop, { type: 'tick' }).state;
    expect(loop).toMatchObject({ parked: true, index: -1 });
    expect(scan(loop, { type: 'tick' }).state).toBe(loop);
    expect(scan(loop, { type: 'enter' }).state).toMatchObject({ parked: false, loops: 0, index: -1 });
  });
});
