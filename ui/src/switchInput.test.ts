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
