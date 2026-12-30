// Saved games in the switch menus: the title's Continue and Load game, and the Game menu during play.
import { defaultSaveName, type SaveMeta } from './saves';
import type { SwitchAction } from './switch-panel';
import type { ScanMode } from './switchScanner';

const PAGE_SIZE = 4;
const CARRY_KEY = 'browsercol-switch-mode';

type Session = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const session = (): Session | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null; // storage blocked: the player turns switch controls on again
  }
};

/** Loading a game and going back to the title are new pages: hand the scan mode over to the next one. */
export function carrySwitchMode(mode: ScanMode, store = session()): void {
  try {
    store?.setItem(CARRY_KEY, mode);
  } catch {
    // As with no storage at all.
  }
}

/** The scan mode the last page handed over, once; null when switch controls were off. */
export function takeSwitchMode(store = session()): ScanMode | null {
  try {
    const mode = store?.getItem(CARRY_KEY);
    store?.removeItem(CARRY_KEY);
    return mode === 'auto' || mode === 'manual' ? mode : null;
  } catch {
    return null;
  }
}

/** What tells a save apart when read aloud: its own name, if it has one, then its nation and turn. */
export function saveLabel(meta: SaveMeta): string {
  const game = defaultSaveName(meta);
  return meta.name === game ? game : `${meta.name} · ${game}`;
}

export function loadActions(
  saves: readonly SaveMeta[],
  offset: number,
  open: (id: number) => void,
  setOffset: (offset: number) => void,
  back: () => void,
): SwitchAction[] {
  const action = (id: string, label: string, run: () => void): SwitchAction => ({ id, label, enabled: true, run });
  return [
    action('back', 'Back', back),
    // Numbered, as two saves of the same turn read alike.
    ...saves
      .slice(offset, offset + PAGE_SIZE)
      .map((m, i) => action(`save-${m.id}`, `${offset + i + 1}. ${saveLabel(m)}`, () => open(m.id))),
    ...(offset > 0 ? [action('newer', 'Newer games', () => setOffset(Math.max(0, offset - PAGE_SIZE)))] : []),
    ...(offset + PAGE_SIZE < saves.length ? [action('older', 'Older games', () => setOffset(offset + PAGE_SIZE))] : []),
  ];
}

/** The Game menu during play, and how the save asked for from it went. */
export type GamePage = { status: 'ready' | 'saving' | 'saved' | 'failed' | 'independence' };

/** Leaving for the hub with play that no save holds: it is saved first. The game saves only on the player's turn. */
export type LeavePage = { status: 'saving' | 'failed' | 'waiting' };

export function leavePrompt(page: LeavePage): string {
  switch (page.status) {
    case 'saving':
      return 'Saving your game, then going back to the hub.';
    case 'failed':
      return 'Your game could not be saved.';
    case 'waiting':
      return 'Your game can be saved when it is your turn again.';
  }
}

/** Leaving without saving is always there, so that a save that never ends cannot trap the player. */
export function leaveActions(
  page: LeavePage,
  run: { stay: () => void; save: () => void; leave: () => void },
): SwitchAction[] {
  return [
    { id: 'leave-stay', label: 'Keep playing', enabled: true, run: run.stay },
    ...(page.status === 'saving' ? [] : [{ id: 'leave-save', label: 'Save and leave', enabled: true, run: run.save }]),
    { id: 'leave-now', label: 'Leave without saving', enabled: true, run: run.leave },
  ];
}

export function gamePrompt(page: GamePage): string {
  switch (page.status) {
    case 'ready':
      return 'Game menu. Choose an action or go back to the map.';
    case 'independence':
      return 'Declaring independence means war with the Crown. Check support and review your new nation’s names?';
    case 'saving':
      return 'Saving your game.';
    case 'saved':
      return 'Your game is saved.';
    case 'failed':
      return 'Your game could not be saved.';
  }
}

export function gameActions(
  page: GamePage,
  ready: boolean,
  run: { save: () => void; saveAndExit: () => void; leave: () => void; back: () => void },
  independence?: { review: () => void; proceed: () => void },
): SwitchAction[] {
  if (page.status === 'independence') {
    return [
      { id: 'game-back', label: 'Back', enabled: true, run: run.back },
      ...(ready && independence
        ? [{ id: 'game-proceed', label: 'Check support', enabled: true, run: independence.proceed }]
        : []),
    ];
  }
  return [
    { id: 'game-back', label: 'Back', enabled: true, run: run.back },
    {
      id: 'game-save',
      label: page.status === 'saved' ? 'Saved. Save again' : 'Save now',
      enabled: ready,
      run: run.save,
    },
    { id: 'game-exit', label: 'Save and return to title', enabled: ready, run: run.saveAndExit },
    ...(ready && independence && (page.status === 'ready' || page.status === 'saved')
      ? [{ id: 'game-independence', label: 'Declare independence', enabled: true, run: independence.review }]
      : []),
    // Only once a save has failed: a full browser must not trap the player in the game.
    ...(page.status === 'failed'
      ? [{ id: 'game-leave', label: 'Return to title without saving', enabled: true, run: run.leave }]
      : []),
  ];
}
