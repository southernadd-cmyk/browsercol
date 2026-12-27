// A treaty made with two switches (BC11b), which saves.ts plays after the battle. The diplomacy preset puts our scout
// beside a French colony: it asks to negotiate, adds gold to an offer, takes it out, adds it again with peace, reads
// the treaty through and sends it, then answers whatever the French say.
import type { Page } from 'playwright-core';
import { switchPlayer } from './switch-player.ts';

/** The choices to make, in order: each waits until the panel shows it. */
const STEPS = [
  'question-give',
  'question-kind-gold',
  'question-add-0',
  'question-remove',
  'question-remove-0',
  'question-give',
  'question-kind-gold',
  'question-add-0',
  'question-relations',
  'question-stance-PEACE',
  'question-review',
  'question-back',
  'question-review',
  'question-send',
];

export async function switchTreaty(page: Page, url: string): Promise<string> {
  const { read, pick, approach } = await switchPlayer(page, url, 'diplomacy');
  let step = 0;
  let stuck = 0;
  let sent = '';
  const answers: string[] = [];
  const end = Date.now() + 240000;
  while (Date.now() < end) {
    const now = await read();
    stuck = now.blocked ? stuck + 1 : 0;
    if (stuck > 25) throw new Error(`the switch panel cannot answer the ${now.dialog} dialog`);
    if (now.blocked || now.choices.length === 0) {
      await page.waitForTimeout(200);
      continue;
    }
    if (step < STEPS.length && now.dialog.includes('negotiation')) {
      if (!now.choices.includes(STEPS[step])) throw new Error(`no ${STEPS[step]} among ${now.choices.join(', ')}`);
      if (STEPS[step] === 'question-send') sent = now.prompt;
      if (await pick(STEPS[step])) step++;
      await page.waitForTimeout(300);
      continue;
    }
    if (now.prompt) {
      if (step === STEPS.length) answers.push(now.prompt);
      const negotiate = now.labels.find(([, label]) => /negotiat/i.test(label));
      // Their answer, and everything else, is taken with the first choice: refuse, cancel or OK.
      await pick(step === 0 && negotiate ? negotiate[0] : now.choices[0]);
      await page.waitForTimeout(300);
      continue;
    }
    if (step === STEPS.length) {
      await page.waitForTimeout(1500);
      const after = await read();
      if (!after.blocked && !after.prompt && after.choices.length > 0)
        return `sent a treaty (${sent}), answered with ${answers.join(' / ') || 'nothing to read'}`;
      continue;
    }
    if (step > 0) throw new Error(`the treaty closed before it was sent, at ${STEPS[step]}`);
    await approach(now.choices, /Scout/);
  }
  throw new Error(`no treaty was sent in time, at ${STEPS[step]}: ${JSON.stringify(await read())}`);
}
