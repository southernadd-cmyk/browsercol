import { describe, expect, it } from 'vite-plus/test';
import { HELP, helpActions, helpSays } from './switch-help';

describe('the switch guide', () => {
  it('goes through every page by the first choice, and closes from any', () => {
    let page: number | null = 0;
    const actions = () =>
      helpActions(
        page!,
        (n) => (page = n),
        () => (page = null),
      );
    for (let i = 1; i < HELP.length; i++) {
      expect(actions().at(-1)?.id).toBe('help-close');
      actions()[0].run();
      expect(page).toBe(i);
    }
    expect(actions().map((a) => a.id)).toEqual(['help-previous', 'help-close']);
    expect(helpSays(0)).toContain('Help 1 of');
    actions().at(-1)!.run();
    expect(page).toBeNull();
  });

  it('keeps each page short enough to listen to', () => {
    for (const p of HELP) expect(p.text.split(/\s+/).length, p.title).toBeLessThanOrEqual(35);
  });
});
