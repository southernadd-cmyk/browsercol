// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { Command } from './input';
import { installSwitchScan, SwitchScanBar } from './switch-scan-bar';
import { registerPanelScan } from './switch-scan-panels';
import type { ScanContext } from './switch-scan';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  localStorage.clear();
  history.replaceState(null, '', '/');
  vi.useRealTimers();
});

const context = (over: Partial<ScanContext> = {}): ScanContext => ({
  ready: true,
  active: true,
  orders: ['fortify'],
  hasEurope: true,
  ...over,
});

/** Install scanning as ?switch=1 does, and give it a frame to draw in. */
function install(over: Partial<ScanContext> = {}) {
  history.replaceState(null, '', '/?switch=1&switchInterval=1000');
  const ran: Command[] = [];
  let stop = () => {};
  act(() => {
    stop = installSwitchScan({ context: () => context(over), run: (c) => ran.push(c) });
  });
  return { ran, stop };
}

/** Press the switch where the page would hear it. */
const press = (key = ' ') => act(() => void fireEvent.keyDown(document.body, { key }));

describe('SwitchScanBar', () => {
  it('shows the path, the highlighted choice in a live region, and the level', () => {
    render(
      <SwitchScanBar
        path={['Orders']}
        items={[
          { id: 'a', label: 'Fortify' },
          { id: 'back', label: 'Back' },
        ]}
        at={0}
        intervalMs={1200}
        paused={false}
      />,
    );
    expect(screen.getByText('Orders')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Fortify');
    expect(screen.getByText('Back')).toBeTruthy();
  });
});

describe('installSwitchScan', () => {
  it('stays away until asked, then scans the main map and runs the picked command', () => {
    vi.useFakeTimers();
    const ran: Command[] = [];
    let stop = () => {};
    act(() => {
      stop = installSwitchScan({ context: () => context(), run: (c) => ran.push(c) });
    });
    expect(document.getElementById('switch-scan')).toBeNull();
    press(); // Space still belongs to the game: nothing is picked
    expect(ran).toEqual([]);
    stop();

    const on = install();
    expect(screen.getByRole('status').textContent).toBe('Move');
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole('status').textContent).toBe('Orders');
    press(); // open Orders
    expect(screen.getByRole('status').textContent).toBe('Fortify');
    press('Enter'); // pick it; Enter does not end the turn
    expect(on.ran).toEqual([{ k: 'fortify' }]);
    expect(screen.getByRole('status').textContent).toBe('Move');
    on.stop();
  });

  it("scans a dialog's controls with its default button first, and marks it where it sits", () => {
    const { stop } = install();
    const box = document.createElement('div');
    box.className = 'modal';
    box.innerHTML = '<section role="dialog"><button>Cancel</button><button data-enter>OK</button></section>';
    document.body.append(box);
    let picked = '';
    box.addEventListener('click', (e) => (picked = (e.target as HTMLElement).textContent ?? ''));
    press(); // the dialog appeared under the highlight: that press picks nothing
    expect(picked).toBe('');
    expect(screen.getByRole('status').textContent).toBe('OK');
    press(); // now the highlight is on OK, the default
    expect(picked).toBe('OK');
    stop();
  });

  it("puts a colony panel's list groups before its buttons and runs the picked move", () => {
    const moved: string[] = [];
    const unregister = registerPanelScan('colony', [
      {
        id: 'assign',
        label: 'Assign colonists',
        children: [{ id: 'work', label: 'Work in the Town Hall', action: () => moved.push('work') }],
      },
    ]);
    const { stop } = install();
    const box = document.createElement('div');
    box.className = 'modal';
    box.innerHTML = '<section role="dialog" data-kind="colony"><button data-enter>OK</button></section>';
    document.body.append(box);
    press(); // the panel appeared under the highlight: that press picks nothing
    expect(screen.getByRole('status').textContent).toBe('Assign colonists');
    press(); // its lists come before its buttons
    expect(screen.getByRole('status').textContent).toBe('Work in the Town Hall');
    press();
    expect(moved).toEqual(['work']);
    unregister();
    stop();
  });

  it('leaves Space and Enter to a text field, and Escape returns from typing to scanning', async () => {
    vi.useFakeTimers();
    const { stop } = install();
    const box = document.createElement('div');
    box.className = 'modal';
    box.innerHTML = '<section role="dialog"><input aria-label="Name"><button data-enter>OK</button></section>';
    await act(async () => {
      document.body.append(box);
    });
    expect(screen.getByRole('status').textContent).toBe('OK');
    act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole('status').textContent).toBe('Name');
    press(); // pick the field: scanning pauses and the field takes the keys
    const input = box.querySelector('input')!;
    expect(document.activeElement).toBe(input);
    expect(screen.getByRole('status').textContent).toContain('Typing');
    act(() => void fireEvent.keyDown(input, { key: ' ' }));
    expect(screen.getByRole('status').textContent).toContain('Typing');
    act(() => void fireEvent.keyDown(input, { key: 'Escape' }));
    expect(screen.getByRole('status').textContent).not.toContain('Typing');
    stop();
  });

  it('turns off from its own settings and back on with Ctrl+Alt+S', () => {
    const { stop } = install();
    for (let i = 0; i < 4; i++) act(() => void fireEvent.keyDown(document.body, { key: ']' }));
    // Faster by the [ and ] keys, kept for the next visit.
    expect(JSON.parse(localStorage.getItem('browsercol.switchScan')!).intervalMs).toBe(400);
    act(() => void fireEvent.keyDown(document.body, { key: 's', ctrlKey: true, altKey: true }));
    expect(document.getElementById('switch-scan')).toBeNull();
    act(() => void fireEvent.keyDown(document.body, { key: 's', ctrlKey: true, altKey: true }));
    expect(document.getElementById('switch-scan')).not.toBeNull();
    stop();
  });
});

describe('the tile menu on the main map', () => {
  it('scans before Scan settings and runs the picked entry', () => {
    vi.useFakeTimers();
    history.replaceState(null, '', '/?switch=1&switchInterval=1000');
    const ran: string[] = [];
    let stop = () => {};
    act(() => {
      stop = installSwitchScan({
        context: () => context(),
        run: () => {},
        tileMenu: () => ({
          id: 'tile-menu',
          label: 'Tile menu',
          open: () => [{ id: 'go', label: 'Go to here', action: () => ran.push('goTo:3,4') }],
        }),
      });
    });
    // Move, Orders, Screens, End turn, then the tile menu.
    for (let i = 0; i < 4; i++) act(() => void vi.advanceTimersByTime(1000));
    expect(screen.getByRole('status').textContent).toBe('Tile menu');
    press();
    expect(screen.getByRole('status').textContent).toBe('Go to here');
    press();
    expect(ran).toEqual(['goTo:3,4']);
    stop();
  });
});
