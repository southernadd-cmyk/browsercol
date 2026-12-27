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
      expect(screen.getByRole('button', { name: 'Switch controls off' }).dataset.scanHighlight).toBe('true');
      next();
      next();
      press('Enter');
      expect(run).toHaveBeenCalledTimes(1);
      unmount();
    } finally {
      Object.defineProperty(window, 'parent', original);
    }
  });
});
