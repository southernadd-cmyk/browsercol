// Playing a debug preset with two switches, for the browser scripts: what the switch panel shows, and picking from it
// with Next and Select alone.
import type { Page } from 'playwright-core';
import type { MapView } from '../src/tileset.ts';
import { DIRECTIONS, target } from './targets.ts';

/** DIRECTIONS in FreeCol's names, as the panel's move buttons have them. */
const NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export async function switchPlayer(page: Page, url: string, preset: string) {
  await page.addInitScript(() => {
    sessionStorage.setItem('browsercol-switch-mode', 'manual');
    let inner: ((name: string, detail: string) => unknown) | undefined;
    Object.defineProperty(window, 'fcClientEvent', {
      configurable: true,
      get: () => inner,
      set: (f: (name: string, detail: string) => unknown) => {
        inner = (name: string, detail: string) => {
          if (name === 'map' || name === 'gameStarted') window.__map = JSON.parse(detail);
          return f(name, detail);
        };
      },
    });
  });
  await page.goto(`${url}?skipstart&debug&preset=${preset}`);
  await page.waitForSelector('.switch-panel', { timeout: 300000, label: 'the switch panel over the preset' });

  const read = () =>
    page.evaluate(() => {
      const panel = document.querySelector('.switch-panel');
      const status = panel?.querySelector('[role=status]')?.textContent ?? '';
      return {
        prompt: panel?.querySelector('[role=alert]')?.textContent ?? '',
        blocked: status.startsWith('Dialog open'),
        dialog: [...document.querySelectorAll<HTMLElement>('[role=dialog]')].map((d) => d.dataset.kind).join(),
        choices: [...document.querySelectorAll<HTMLButtonElement>('[data-switch-action]')]
          .filter((b) => !b.disabled && !['mode', 'exit'].includes(b.dataset.switchAction!))
          .map((b) => b.dataset.switchAction!),
        labels: [...document.querySelectorAll<HTMLButtonElement>('[data-switch-action]:not(:disabled)')].map(
          (b) => [b.dataset.switchAction!, b.textContent ?? ''] as const,
        ),
      };
    });
  /** Next until the choice is lit, then Select. False if the panel changed under the player meanwhile. */
  const pick = async (id: string) => {
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Space');
      const lit = await page.evaluate(
        () => document.querySelector<HTMLElement>('[data-scan-highlight=true]')?.dataset.switchAction,
      );
      if (lit !== id) continue;
      await page.keyboard.press('Enter');
      return true;
    }
    return false;
  };

  /** One step towards meeting the foreign unit or settlement beside a unit of the kind wanted, or on to the next unit. */
  const approach = async (choices: string[], unit = /./) => {
    const map: MapView | undefined = await page.evaluate(() => window.__map);
    const at = map?.ourTurn && unit.test(map.activeUnit?.label ?? '') ? target(map) : null;
    const go = at ? 'move-' + NAMES[DIRECTIONS.findIndex((d) => d.key === at.key)] : '';
    const moving = choices.some((c) => /^move-[NESW]{1,2}$/.test(c));
    if (moving) {
      // The panel keeps the diagonals on a page of their own.
      const diagonal = go.length === 'move-NE'.length && choices.includes('move-diagonal');
      await pick(choices.includes(go) ? go : diagonal ? 'move-diagonal' : 'unit-back');
    } else if (go && choices.includes('move-unit')) await pick('move-unit');
    else if (choices.includes('next')) await pick('next');
    else if (choices.includes('menu')) await pick('menu');
    await page.waitForTimeout(300);
  };
  return { read, pick, approach };
}
