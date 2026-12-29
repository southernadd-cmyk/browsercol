// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { SaveMeta } from './saves';
import type { SwitchAccess } from './switch-panel';
import {
  carrySwitchMode,
  gameActions,
  gamePrompt,
  leaveActions,
  leavePrompt,
  loadActions,
  saveLabel,
  takeSwitchMode,
} from './switch-saves';
import { TitleScreen } from './title-screen';

afterEach(cleanup);

const save = (id: number, turn = id, name?: string): SaveMeta => {
  const year = 1492 + turn;
  return { id, name: name ?? `Dutch, turn ${turn} (${year})`, date: id, turn, year, nation: 'Dutch', size: 1 };
};

function press(code: 'Space' | 'Enter') {
  fireEvent.keyDown(window, { code });
  fireEvent.keyUp(window, { code });
}
function scanTo(name: string | RegExp) {
  const target = screen.getByRole('button', { name });
  for (let i = 0; i <= screen.getAllByRole('button').length; i++) {
    press('Space');
    if (target.dataset.scanHighlight === 'true') return press('Enter');
  }
  throw new Error('switch scan missed ' + String(name));
}
const access: SwitchAccess = { enabled: true, setEnabled: () => {}, mode: 'manual', setMode: () => {} };

describe('saved games on the switch title menu', () => {
  it('continues the newest game and says which it is', () => {
    const opened: number[] = [];
    const chosen = vi.fn();
    render(
      <TitleScreen
        newGame={() => {}}
        saves={[save(9), save(4)]}
        open={(id) => opened.push(id)}
        chosen={chosen}
        switchAccess={access}
      />,
    );
    press('Space');
    expect(screen.getByRole('button', { name: 'Continue: Dutch, turn 9 (1501)' }).dataset.scanHighlight).toBe('true');
    press('Enter');
    expect(opened).toEqual([9]);
    expect(chosen).toHaveBeenCalledTimes(1);
  });

  it('loads an older game from a later page, with a way back', () => {
    const opened: number[] = [];
    const saves = [9, 8, 7, 6, 5, 4].map((n) => save(n));
    render(<TitleScreen newGame={() => {}} saves={saves} open={(id) => opened.push(id)} switchAccess={access} />);
    scanTo('Load game');
    expect(screen.getByText('Your saved games, newest first: 1 to 4 of 6.')).toBeTruthy();
    press('Enter');
    expect(opened).toEqual([]);
    scanTo('Older games');
    expect(screen.getByText('Your saved games, newest first: 5 to 6 of 6.')).toBeTruthy();
    scanTo('Newer games');
    scanTo('Back');
    expect(screen.getByRole('button', { name: 'New game' })).toBeTruthy();
    scanTo('Load game');
    scanTo('Older games');
    scanTo('6. Dutch, turn 4 (1496)');
    expect(opened).toEqual([4]);
  });

  it('skips Continue and Load game with nothing saved, and shows why a save would not open', () => {
    render(<TitleScreen newGame={() => {}} open={() => {}} openNote="That save is gone." switchAccess={access} />);
    expect(screen.getByRole('button', { name: 'Continue' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Load game' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('alert').textContent).toBe('That save is gone.');
    press('Space');
    expect(screen.getByRole('button', { name: 'New game' }).dataset.scanHighlight).toBe('true');
  });
});

describe('switch save labels and menus', () => {
  it('names autosaves and numbers rows, as two saves of one turn read alike', () => {
    expect(saveLabel(save(3))).toBe('Dutch, turn 3 (1495)');
    expect(saveLabel(save(3, 3, 'Autosave'))).toBe('Autosave · Dutch, turn 3 (1495)');
    const none = () => undefined;
    const rows = loadActions([save(2, 1), save(1, 1)], 0, none, none, none);
    expect(rows.map((a) => a.label)).toEqual(['Back', '1. Dutch, turn 1 (1493)', '2. Dutch, turn 1 (1493)']);
  });

  it('reviews independence before invoking the engine and keeps Back first', () => {
    const run = { save: vi.fn(), saveAndExit: vi.fn(), leave: vi.fn(), back: vi.fn() };
    const declaration = { review: vi.fn(), proceed: vi.fn() };
    const page = { status: 'independence' } as const;
    const open = gameActions({ status: 'ready' }, true, run, declaration);
    open.find((a) => a.id === 'game-independence')!.run();
    expect(declaration.review).toHaveBeenCalledTimes(1);
    expect(gamePrompt(page)).toContain('war');
    const choices = gameActions(page, true, run, declaration);
    expect(choices.map((a) => a.id)).toEqual(['game-back', 'game-proceed']);
    choices[0].run();
    expect(run.back).toHaveBeenCalledTimes(1);
    expect(declaration.proceed).not.toHaveBeenCalled();
    expect(gameActions(page, false, run, declaration)).toHaveLength(1);
    expect(gameActions(page, true, run)).toHaveLength(1);
    choices[1].run();
    expect(declaration.proceed).toHaveBeenCalledTimes(1);
  });

  it('offers to leave without saving only after a save has failed', () => {
    const run = { save: vi.fn(), saveAndExit: vi.fn(), leave: vi.fn(), back: vi.fn() };
    const ids = (status: 'ready' | 'saved' | 'failed') => gameActions({ status }, true, run).map((a) => a.id);
    expect(ids('ready')).toEqual(['game-back', 'game-save', 'game-exit']);
    expect(ids('saved')).toEqual(['game-back', 'game-save', 'game-exit']);
    expect(ids('failed')).toEqual(['game-back', 'game-save', 'game-exit', 'game-leave']);
    expect(gamePrompt({ status: 'failed' })).toContain('could not be saved');
    expect(gameActions({ status: 'ready' }, false, run).filter((a) => a.enabled)).toHaveLength(1);
  });
});

describe('switch controls across a page load', () => {
  it('hands the scan mode over once', () => {
    expect(takeSwitchMode()).toBeNull();
    carrySwitchMode('manual');
    expect(takeSwitchMode()).toBe('manual');
    expect(takeSwitchMode()).toBeNull();
    sessionStorage.setItem('browsercol-switch-mode', 'other');
    expect(takeSwitchMode()).toBeNull();
  });

  it('does without storage', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    const store = { getItem: blocked, setItem: blocked, removeItem: blocked };
    expect(() => carrySwitchMode('auto', store)).not.toThrow();
    expect(takeSwitchMode(store)).toBeNull();
  });
});

describe('leaving for the hub', () => {
  it('never traps the player, whatever becomes of the save', () => {
    const run = { stay: vi.fn(), save: vi.fn(), leave: vi.fn() };
    const ids = (status: 'saving' | 'failed' | 'waiting') => leaveActions({ status }, run).map((a) => a.id);
    expect(ids('saving')).toEqual(['leave-stay', 'leave-now']);
    expect(ids('failed')).toEqual(['leave-stay', 'leave-save', 'leave-now']);
    expect(ids('waiting')).toEqual(ids('failed'));
    expect(leavePrompt({ status: 'failed' })).toContain('could not be saved');
    for (const a of leaveActions({ status: 'failed' }, run)) a.run();
    for (const f of Object.values(run)) expect(f).toHaveBeenCalledTimes(1);
  });
});
