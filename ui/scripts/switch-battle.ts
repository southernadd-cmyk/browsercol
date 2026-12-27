// A battle fought with two switches (BC11a), which saves.ts plays after its own checks. The combat preset puts our
// army beside a French one: every question on the way is answered from the switch panel alone, the first attack is
// called off and the next one made. Fails when a question leaves the panel with nothing to choose.
import type { Page } from 'playwright-core';
import { switchPlayer } from './switch-player.ts';

export async function switchBattle(page: Page, url: string): Promise<string> {
  const { read, pick, approach } = await switchPlayer(page, url, 'combat');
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
    await approach(now.choices);
  }
  throw new Error(`no attack was made in time: ${JSON.stringify(await read())}`);
}
