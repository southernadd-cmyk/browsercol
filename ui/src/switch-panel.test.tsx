// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { SwitchPanel, type SwitchContext } from './switch-panel';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function press(code: 'Space' | 'Enter') {
  fireEvent.keyDown(window, { code });
  fireEvent.keyUp(window, { code });
}

function setup() {
  vi.useFakeTimers();
  const run = vi.fn();
  const close = vi.fn();
  let context: SwitchContext = {
    key: 'turn-1',
    blocked: false,
    actions: [
      { id: 'unit', label: 'Next unit', enabled: true, run },
      { id: 'end', label: 'End turn', enabled: false, run },
    ],
  };
  const readContext = () => context;
  const ui = render(<SwitchPanel context={context} readContext={readContext} close={close} />);
  return {
    run,
    close,
    update: (next: Partial<SwitchContext>, rerender = true) => {
      context = { ...context, ...next };
      if (rerender) ui.rerender(<SwitchPanel context={context} readContext={readContext} close={close} />);
    },
    unmount: ui.unmount,
  };
}

describe('visible switch controls', () => {
  it('starts neutral, skips disabled actions, filters repeated presses and disposes the timer', () => {
    const { run, unmount } = setup();
    expect(screen.getByText('Wait for the highlight, then press your switch to choose.')).toBeTruthy();
    press('Enter');
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'End turn' })).toHaveProperty('disabled', true);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole('button', { name: 'Next unit' }).dataset.scanHighlight).toBe('true');
    fireEvent.keyDown(window, { code: 'Enter' });
    fireEvent.keyDown(window, { code: 'Enter', repeat: true });
    fireEvent.keyDown(window, { code: 'Enter' });
    fireEvent.keyUp(window, { code: 'Enter' });
    expect(run).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toContain('Neutral');
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.getByRole('button', { name: 'Use two switches' }).dataset.scanHighlight).toBe('true');
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(fireEvent.keyDown(window, { code: 'Enter' })).toBe(true);
  });

  it('can change to two switches, park on blur and close via scanning', () => {
    const { run, close } = setup();
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    press('Enter');
    expect(screen.getByRole('region', { name: 'Switch controls' }).dataset.switchMode).toBe('manual');
    press('Space');
    fireEvent.blur(window);
    expect(screen.getByText('Next switch moves · Select switch chooses')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Parked. Press your select switch to resume.');
    press('Enter');
    expect(run).not.toHaveBeenCalled();
    press('Space');
    press('Space');
    press('Space');
    expect(screen.getByRole('button', { name: 'Switch controls off' }).dataset.scanHighlight).toBe('true');
    press('Enter');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('rejects a stale selection before render, then restarts at neutral when context changes', () => {
    const { run, update } = setup();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    update({ key: 'turn-2' }, false);
    press('Enter');
    expect(run).not.toHaveBeenCalled();
    update({});
    expect(screen.getByRole('status').textContent).toContain('Neutral');
  });

  it('rejects a changed label before commit and resumes if the original choices return', () => {
    const { run, update } = setup();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    const choice = { id: 'unit', enabled: true, run };
    const end = { id: 'end', label: 'End turn', enabled: false, run };
    update({ actions: [{ ...choice, label: 'Different unit' }, end] }, false);
    press('Enter');
    expect(run).not.toHaveBeenCalled();
    update({ actions: [{ ...choice, label: 'Next unit' }, end] });
    press('Enter');
    expect(run).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    press('Enter');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('requires a fresh manual step after a question changes with identical buttons', () => {
    const { run, update } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Use two switches' }));
    update({ prompt: 'First unit?' });
    press('Space');
    update({ prompt: 'Second unit?' });
    press('Enter');
    expect(run).not.toHaveBeenCalled();
    press('Space');
    press('Enter');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('ignores a held select across a busy period until release and a new press', () => {
    const { run, update } = setup();
    update({ busy: true });
    fireEvent.keyDown(window, { code: 'Enter' });
    update({ busy: false });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    fireEvent.keyDown(window, { code: 'Enter', repeat: true });
    fireEvent.keyDown(window, { code: 'Enter' });
    expect(run).not.toHaveBeenCalled();
    fireEvent.keyUp(window, { code: 'Enter' });
    press('Enter');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('consumes both switches while a command settles and restarts neutral', () => {
    const { run, update } = setup();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    update({ busy: true });
    expect(screen.getByRole('status').textContent).toContain('Waiting for the game');
    expect(fireEvent.keyDown(window, { code: 'Enter' })).toBe(false);
    fireEvent.keyUp(window, { code: 'Enter' });
    press('Space');
    expect(run).not.toHaveBeenCalled();
    update({ busy: false });
    press('Enter');
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('Neutral');
  });

  it('pauses for a dialog, never activates map actions, and restarts at neutral after it closes', () => {
    const { run, update } = setup();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    update({ blocked: true });
    expect(screen.getByRole('status').textContent).toContain('Dialog open');
    expect(fireEvent.keyDown(window, { code: 'Enter' })).toBe(true);
    fireEvent.keyUp(window, { code: 'Enter' });
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(run).not.toHaveBeenCalled();
    update({ blocked: false });
    press('Enter');
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('Neutral');
  });
});

describe('the hosted switch panel', () => {
  it('uses live hub mode, interval, display settings and rejects another window', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'parent')!;
    const hub = {
      location: { origin: window.location.origin, pathname: '/switch/' },
      NarbeScanManager: { getSettings: () => ({ autoScan: false, scanInterval: 3000 }) },
      NarbeVoiceManager: { getSettings: () => ({ ttsEnabled: false }) },
      postMessage: vi.fn(),
    };
    Object.defineProperty(window, 'parent', { configurable: true, value: hub });
    try {
      const { run, unmount } = setup();
      const panel = screen.getByRole('region', { name: 'Switch controls' });
      expect(panel.dataset.switchMode).toBe('manual');
      expect(screen.queryByRole('button', { name: 'Use one switch' })).toBeNull();
      expect(hub.postMessage).toHaveBeenCalledTimes(3);
      const send = (source: unknown, type: string, settings: unknown) => {
        act(() => {
          window.dispatchEvent(
            Object.assign(new Event('message'), {
              source,
              origin: window.location.origin,
              data: { type, settings },
            }),
          );
        });
      };
      send({}, 'narbe-scan-settings-changed', { autoScan: true });
      expect(panel.dataset.switchMode).toBe('manual');
      send(hub, 'narbe-scan-settings-changed', { autoScan: true, scanInterval: 3000 });
      send(hub, 'switch-hub-display-settings-changed', { largeText: true, highlight: 'pink', highContrast: true });
      expect(panel.dataset.switchMode).toBe('auto');
      expect(panel.dataset.switchLarge).toBe('true');
      expect(panel.dataset.switchColour).toBe('pink');
      expect(panel.dataset.switchContrast).toBe('true');
      act(() => {
        vi.advanceTimersByTime(2999);
      });
      expect(screen.getByRole('status').textContent).toContain('Neutral');
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByRole('button', { name: 'Next unit' }).dataset.scanHighlight).toBe('true');
      press('Enter');
      expect(run).toHaveBeenCalledTimes(1);
      unmount();
    } finally {
      Object.defineProperty(window, 'parent', original);
    }
  });

  it('takes a press while the label is still being spoken', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'parent')!;
    const speak = vi.fn(() => true);
    const hub = {
      location: { origin: window.location.origin, pathname: '/switch/' },
      NarbeScanManager: { getSettings: () => ({ autoScan: false, waitForSpeech: true }) },
      NarbeVoiceManager: { getSettings: () => ({ ttsEnabled: true }) },
      SwitchHubSpeech: { version: 1, speak, cancel: () => true },
      postMessage: vi.fn(),
    };
    Object.defineProperty(window, 'parent', { configurable: true, value: hub });
    try {
      const { run, unmount } = setup();
      const next = () => {
        act(() => {
          vi.advanceTimersByTime(100);
        });
        press('Space');
      };
      // The bridge never reports an end, so every label here is still being spoken at the next press.
      next();
      expect(speak).toHaveBeenLastCalledWith(window, 'Next unit', expect.any(Function));
      next();
      expect(screen.getByRole('button', { name: 'Exit to hub' }).dataset.scanHighlight).toBe('true');
      next();
      next();
      press('Enter');
      expect(run).toHaveBeenCalledTimes(1);
      unmount();
    } finally {
      Object.defineProperty(window, 'parent', original);
    }
  });

  it('says the question once before the choices, holds the scan for it, and says it again when asked', () => {
    const original = Object.getOwnPropertyDescriptor(window, 'parent')!;
    const spoken: string[] = [];
    let finish = () => {};
    const hub = {
      location: { origin: window.location.origin, pathname: '/switch/' },
      NarbeScanManager: { getSettings: () => ({ autoScan: true, waitForSpeech: false, scanInterval: 2000 }) },
      NarbeVoiceManager: { getSettings: () => ({ ttsEnabled: true }) },
      SwitchHubSpeech: {
        version: 1,
        speak: (_: Window, text: string, done: () => void) => {
          spoken.push(text);
          finish = done;
          return true;
        },
        cancel: () => true,
      },
      postMessage: vi.fn(),
    };
    Object.defineProperty(window, 'parent', { configurable: true, value: hub });
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
    try {
      const { update, unmount } = setup();
      update({ key: 'turn-2', say: 'Turn 2. Caravel · 4 moves' });
      expect(spoken).toEqual(['Turn 2. Caravel. 4 moves']);
      wait(4000);
      expect(spoken).toHaveLength(1);
      act(() => finish());
      wait(2000);
      expect(spoken.at(-1)).toBe('Next unit');
      wait(2000);
      expect(spoken.at(-1)).toBe('Say it again');
      // Round past Exit to neutral: silent, as it has been said.
      wait(2000);
      wait(2000);
      expect(spoken).toEqual(['Turn 2. Caravel. 4 moves', 'Next unit', 'Say it again', 'Exit to hub']);
      wait(2000);
      wait(2000);
      expect(spoken.at(-1)).toBe('Say it again');
      press('Enter');
      expect(spoken.at(-1)).toBe('Turn 2. Caravel. 4 moves');
      // While the game works nothing is said; the same page after it is news again.
      act(() => finish());
      const before = spoken.length;
      update({ busy: true });
      expect(spoken).toHaveLength(before);
      update({ busy: false });
      expect(spoken.slice(before)).toEqual(['Turn 2. Caravel. 4 moves']);
      unmount();
    } finally {
      Object.defineProperty(window, 'parent', original);
    }
  });

  it('asks once before leaving for the hub, with the way back first', () => {
    vi.useFakeTimers();
    const original = Object.getOwnPropertyDescriptor(window, 'parent')!;
    const hub = {
      location: window.location,
      postMessage: vi.fn(),
      NarbeScanManager: { getSettings: () => ({ autoScan: false }) },
      NarbeVoiceManager: { getSettings: () => ({ ttsEnabled: false }) },
    };
    const path = window.location.pathname;
    window.history.replaceState(null, '', '/switch/');
    Object.defineProperty(window, 'parent', { configurable: true, value: hub });
    try {
      const run = vi.fn();
      const leave = vi.fn();
      const close = vi.fn();
      const context = {
        key: 'map',
        blocked: false,
        actions: [{ id: 'next', label: 'Next unit', enabled: true, run }],
      };
      const panel = (more: { leave?: { prompt: string; run: () => void } }) => (
        <SwitchPanel context={context} readContext={() => context} close={close} {...more} />
      );
      const { rerender } = render(panel({ leave: { prompt: 'Leave? Saved first.', run: leave } }));
      const names = () => screen.getAllByRole('button').map((b) => b.textContent);
      const pick = (name: string) => {
        for (let i = 0; i < 4; i++) {
          // The hub's filter drops a press within 50 ms of the last.
          act(() => {
            vi.advanceTimersByTime(100);
          });
          press('Space');
          if (screen.getByRole('button', { name }).dataset.scanHighlight === 'true') return press('Enter');
        }
        throw new Error('missed ' + name);
      };
      expect(names()).toEqual(['Next unit', 'Exit to hub']);
      pick('Exit to hub');
      expect(screen.getByRole('alert').textContent).toBe('Leave? Saved first.');
      expect(names()).toEqual(['Back', 'Exit to hub']);
      // Neutral at first: a late press leaves nothing.
      press('Enter');
      expect(leave).not.toHaveBeenCalled();
      pick('Back');
      expect(names()).toEqual(['Next unit', 'Exit to hub']);
      pick('Exit to hub');
      pick('Exit to hub');
      expect(leave).toHaveBeenCalledTimes(1);
      hub.postMessage.mockClear();
      rerender(panel({}));
      pick('Exit to hub');
      pick('Exit to hub');
      expect(hub.postMessage).toHaveBeenCalledExactlyOnceWith({ action: 'focusBackButton' }, window.location.origin);
      expect(run).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'parent', original);
      window.history.replaceState(null, '', path);
    }
  });
});
