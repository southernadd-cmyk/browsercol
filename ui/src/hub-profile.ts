// Whose saves and settings these are (BC14b). The Switch Game Hub opens a game with ?hubProfile=<id>, a random
// identity for the player chosen there. What the game keeps in the browser is then kept under that player's own names
// (the hub's docs/PROTOCOL.md, profile save contract v1), so players do not see or replace each other's games, and
// the hub can clear one player by those names. On its own the game keeps the names it always had. An address that
// names a player but was not opened by the hub keeps nothing, so that it cannot touch anyone's games.
// This keeps trusted games apart; it is not a security boundary.
import { hubParent } from './switch-preferences';

const GAME_ID = 'browsercol';
const PARAM = 'hubProfile';

export type HubProfile = { mode: 'standalone' } | { mode: 'player'; id: string } | { mode: 'invalid' };

export function hubProfile(target: Window): HubProfile {
  const ids = new URLSearchParams(target.location.search).getAll(PARAM);
  if (ids.length === 0) return { mode: 'standalone' };
  const [id] = ids;
  return ids.length === 1 && /^[0-9a-f]{32}$/.test(id!) && hubParent(target)
    ? { mode: 'player', id: id! }
    : { mode: 'invalid' };
}

/** The name a record is kept under, given its name outside the hub; null when it is not to be kept. */
export function recordName(profile: HubProfile, record: string, standalone: string): string | null {
  switch (profile.mode) {
    case 'standalone':
      return standalone;
    case 'player':
      return `switch-hub-save-v1:${profile.id}:${GAME_ID}:${record}`;
    case 'invalid':
      return null;
  }
}

/** This page's player, read once: the page's own reloads keep the address's identity (keepProfile). */
const current: HubProfile = typeof window === 'undefined' ? { mode: 'standalone' } : hubProfile(window);

export const profileUnknown = current.mode === 'invalid';

/** The saves' database, for the page and its Worker, which cannot see the hub; null when saves are not to be kept. */
export const savesDatabase = (): string | null => recordName(current, 'files', 'freecol-saves');

type Settings = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * localStorage with each name made the player's own. It throws where localStorage does (storage blocked), which the
 * callers handle.
 */
export function playerSettings(profile: HubProfile = current, storage: () => Settings = () => localStorage): Settings {
  const name = (key: string) => recordName(profile, key, key);
  return {
    getItem: (key) => {
      const own = name(key);
      return own === null ? null : storage().getItem(own);
    },
    setItem: (key, value) => {
      const own = name(key);
      if (own !== null) storage().setItem(own, value);
    },
    removeItem: (key) => {
      const own = name(key);
      if (own !== null) storage().removeItem(own);
    },
  };
}

/** The query of another page of the game, with this page's player: without it the next page would be nobody's. */
export function keepProfile(next: string, now: string): string {
  const ids = new URLSearchParams(now).getAll(PARAM);
  if (ids.length === 0) return next;
  const params = new URLSearchParams(next);
  params.delete(PARAM);
  for (const id of ids) params.append(PARAM, id);
  return params.toString();
}

/** Ask the hub to close the game and show its games again. False when the hub did not open it. */
export function leaveForHub(target: Window = window): boolean {
  const parent = hubParent(target);
  if (!parent) return false;
  parent.postMessage({ action: 'focusBackButton' }, target.location.origin);
  return true;
}
