// A battle fought with two switches (BC11a), which saves.ts plays after its own checks. The combat preset puts our
// army beside a French one: every question on the way is answered from the switch panel alone, the first attack is
// called off and the next one made. Fails when a question leaves the panel with nothing to choose.
import type { Page } from 'playwright-core';
import { DIRECTIONS, target } from './targets.ts';

/** DIRECTIONS in FreeCol's names, as the panel's move buttons have them. */
const NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export async function switchBattle(page: Page, url: string): Promise<string> {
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
  await page.goto(`${url}?skipstart&debug&preset=combat`);
  await page.waitForSelector('.switch-panel', { timeout: 300000, label: 'the switch panel over the battle' });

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

  let calledOff = 0;
  let fought = 0;
  let stuck = 0;
  const asked = new Set<string>();
  const end = Date.now() + 240000;
  while (Date.now() < end) {
    const now = await read();
    // A dialog may open a moment before the panel follows it: only one that stays is stuck.
    stuck = now.blocked ? stuck + 1 : 0;
    if (stuck > 25) throw new Error(`the switch panel cannot answer the ${now.dialog} dialog`);
    if (now.blocked || now.choices.length === 0) {
      await page.waitForTimeout(200);
      continue;
    }
    if (now.prompt) {
      asked.add(now.dialog || 'question');
      if (now.choices.includes('question-attack')) {
        const attack = calledOff > 0;
        if (await pick(attack ? 'question-attack' : 'question-cancel')) {
          if (attack) fought++;
          else calledOff++;
        }
      } else {
        // The last choice goes on (attack the settlement, OK); the first backs out.
        await pick(now.choices.at(-1)!);
      }
      await page.waitForTimeout(300);
      continue;
    }
    // What the fight brings up has been answered and the map is back.
    if (fought > 0) {
      await page.waitForTimeout(1500);
      const after = await read();
      if (!after.blocked && !after.prompt && after.choices.length > 0)
        return `called off ${calledOff} attack and made ${fought}, answering ${[...asked].join(', ')}`;
      continue;
    }
    const map = await page.evaluate(() => window.__map);
    const at = map?.ourTurn ? target(map) : null;
    const go = at ? 'move-' + NAMES[DIRECTIONS.findIndex((d) => d.key === at.key)] : '';
    const moving = now.choices.some((c) => /^move-[NESW]{1,2}$/.test(c));
    if (moving) await pick(now.choices.includes(go) ? go : 'unit-back');
    else if (go && now.choices.includes('move-unit')) await pick('move-unit');
    else if (now.choices.includes('next')) await pick('next');
    await page.waitForTimeout(300);
  }
  throw new Error(`no attack was made in time: ${JSON.stringify(await read())}`);
}
