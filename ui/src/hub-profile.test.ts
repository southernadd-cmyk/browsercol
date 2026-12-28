import { describe, expect, it, vi } from 'vite-plus/test';
import { hubProfile, keepProfile, leaveForHub, playerSettings, recordName, type HubProfile } from './hub-profile';
import { readWorkerName, workerName } from './worker-name';

const ID = 'a'.repeat(32);
const OTHER = 'b'.repeat(32);
const origin = 'https://example.test';

function page(search: string, path = '/switch/', parentOrigin = origin) {
  const postMessage = vi.fn();
  const parent = { location: { origin: parentOrigin, pathname: path }, postMessage };
  return { target: { location: { origin, search }, parent } as unknown as Window, postMessage };
}
const alone = (search: string) => {
  const target = { location: { origin, search } } as unknown as Window;
  return Object.assign(target, { parent: target });
};

describe('whose game it is', () => {
  it('takes the player from the hub alone, and nobody from a malformed address', () => {
    expect(hubProfile(page(`?new=&hubProfile=${ID}`).target)).toEqual({ mode: 'player', id: ID });
    expect(hubProfile(page('?new=').target)).toEqual({ mode: 'standalone' });
    expect(hubProfile(alone(''))).toEqual({ mode: 'standalone' });
    for (const target of [
      alone(`?hubProfile=${ID}`),
      page(`?hubProfile=${ID}`, '/elsewhere/').target,
      page(`?hubProfile=${ID}`, '/switch/', 'https://other.test').target,
      page('?hubProfile=').target,
      page(`?hubProfile=${ID.toUpperCase()}`).target,
      page(`?hubProfile=${ID}0`).target,
      page(`?hubProfile=${ID}&hubProfile=${OTHER}`).target,
    ])
      expect(hubProfile(target)).toEqual({ mode: 'invalid' });
  });

  it('names records as the hub clears them, and as they always were outside it', () => {
    expect(recordName({ mode: 'player', id: ID }, 'files', 'freecol-saves')).toBe(
      `switch-hub-save-v1:${ID}:browsercol:files`,
    );
    expect(recordName({ mode: 'standalone' }, 'files', 'freecol-saves')).toBe('freecol-saves');
    expect(recordName({ mode: 'invalid' }, 'files', 'freecol-saves')).toBeNull();
  });

  it('keeps each player’s settings apart, with no fallback to the shared ones', () => {
    const kept = new Map([['freecol.prefs', 'shared']]);
    const storage = {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    };
    const of = (profile: HubProfile) => playerSettings(profile, () => storage);
    const a = of({ mode: 'player', id: ID });
    expect(a.getItem('freecol.prefs')).toBeNull();
    a.setItem('freecol.prefs', 'mine');
    of({ mode: 'invalid' }).setItem('freecol.prefs', 'nobody');
    expect(of({ mode: 'invalid' }).getItem('freecol.prefs')).toBeNull();
    expect(of({ mode: 'player', id: OTHER }).getItem('freecol.prefs')).toBeNull();
    expect(of({ mode: 'standalone' }).getItem('freecol.prefs')).toBe('shared');
    expect(a.getItem('freecol.prefs')).toBe('mine');
    a.removeItem('freecol.prefs');
    expect([...kept]).toEqual([['freecol.prefs', 'shared']]);
  });

  it('carries the player to the game’s next page, malformed or not', () => {
    expect(keepProfile('load=4', `?new=&hubProfile=${ID}`)).toBe(`load=4&hubProfile=${ID}`);
    expect(keepProfile(`new=&hubProfile=${ID}`, `?hubProfile=${ID}`)).toBe(`new=&hubProfile=${ID}`);
    expect(keepProfile('new=', '?hubProfile=x&hubProfile=y')).toBe('new=&hubProfile=x&hubProfile=y');
    expect(keepProfile('new=', '?load=4')).toBe('new=');
  });

  it('asks only the hub to close the game', () => {
    const { target, postMessage } = page('');
    expect(leaveForHub(target)).toBe(true);
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ action: 'focusBackButton' }, origin);
    const other = page('', '/elsewhere/');
    expect(leaveForHub(other.target)).toBe(false);
    expect(other.postMessage).not.toHaveBeenCalled();
  });

  it('tells the Worker whose saves to open', () => {
    for (const setup of [
      { timing: true, saves: 'freecol-saves' },
      { timing: false, saves: null },
    ])
      expect(readWorkerName(workerName(setup))).toEqual(setup);
  });
});
