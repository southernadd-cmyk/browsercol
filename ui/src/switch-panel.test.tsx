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
    expect(screen.getByRole('status').textContent).toContain('Parked');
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
