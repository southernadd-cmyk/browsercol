import { describe, expect, it } from 'vite-plus/test';
import { attachSwitchInput } from './switchInput.ts';
import { createScanner } from './switchScanner.ts';

describe('switch input adapter', () => {
  it('filters repeated presses and releases listeners on disposal', () => {
    const target = new EventTarget();
    const selected: (number | null)[] = [];
    const host = Object.assign(target, {
      setInterval: () => 1,
      clearInterval: () => undefined,
    }) as unknown as Window;
    const input = attachSwitchInput(createScanner('manual', 2), 1000, (_, choice) => selected.push(choice), host);
    const key = (type: string, code: string, repeat = false) =>
      target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat }));
    try {
      key('keydown', 'Space');
      key('keydown', 'Space', true);
      key('keydown', 'Space');
      key('keyup', 'Space');
      key('keydown', 'Enter');
      expect(selected).toEqual([null, 0]);
    } finally {
      input.dispose();
    }
    key('keydown', 'Space');
    expect(selected).toEqual([null, 0]);
  });
});

describe('hub input filtering', () => {
  it('honours the input interval across releases and reconfigures the scan timer without duplicate listeners', () => {
    const target = new EventTarget();
    let time = 0;
    let nextTimer = 0;
    const timers = new Map<number, number>();
    const selected: (number | null)[] = [];
    const host = Object.assign(target, {
      performance: { now: () => time },
      setInterval: (_cb: () => void, interval: number) => {
        timers.set(++nextTimer, interval);
        return nextTimer;
      },
      clearInterval: (id: number) => timers.delete(id),
    }) as unknown as Window;
    const input = attachSwitchInput(createScanner('manual', 2), 2000, (_, choice) => selected.push(choice), host);
    const press = (code: string) => {
      for (const type of ['keydown', 'keyup'])
        target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, repeat: false }));
    };
    input.configure(4000, 100);
    expect([...timers.values()]).toEqual([4000]);
    press('Space');
    time = 50;
    press('Space');
    expect(selected).toEqual([null]);
    time = 100;
    press('Enter');
    expect(selected).toEqual([null, 0]);
    expect([...timers.values()]).toEqual([4000]);
    input.dispose();
    expect(timers.size).toBe(0);
  });
});
