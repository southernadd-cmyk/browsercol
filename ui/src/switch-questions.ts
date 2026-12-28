// The game's questions and panels that need more than one press to answer, or more than a plain yes or no:
// attacks, founding fathers, goods to take or throw away, other nations' offers, and a way out of every panel.
import type { Dialog } from './dialogs';
import type { SwitchAction, SwitchContext } from './switch-panel';
import { negotiation, type Treaty } from './switch-negotiation';

type Of<K extends Dialog['kind']> = Extract<Dialog, { kind: K }>;

/** How far the player has got with one dialog; another dialog starts afresh. */
type Page = { dialog: number; offset: number; picked?: number[]; allPorts?: boolean; treaty?: Treaty };

/** How many things to choose from a page holds. */
export const size = 4;

export function questionMenu(current: () => Dialog | null, draw: () => void) {
  let page: Page | null = null;

  const read = (dialog: Dialog): SwitchContext | null => {
    const here = page?.dialog === dialog.id ? page : null;
    const offset = here?.offset ?? 0;
    const go = (next: Partial<Page>) => {
      page = { offset, ...here, ...next, dialog: dialog.id };
      draw();
    };
    const button = (id: string, label: string, run: () => void, enabled = true): SwitchAction => ({
      id: 'question-' + id,
      label,
      enabled,
      run: () => {
        if (enabled && current() === dialog && (page?.dialog === dialog.id ? page : null) === here) run();
      },
    });
    const panel = (prompt: string, actions: SwitchAction[]): SwitchContext => ({
      key: JSON.stringify(['question', dialog.id, dialog.kind, here, prompt]),
      blocked: false,
      prompt,
      actions,
    });
    const more = (length: number) => {
      if (length <= size) return [];
      const next = offset + size >= length ? 0 : offset + size;
      return [button('more', next ? 'More' : 'First page', () => go({ offset: next }))];
    };
    /** A panel that only tells something. */
    const told = (text: (string | null | undefined)[]) =>
      panel(text.filter(Boolean).join(' · '), [button('close', 'Close', () => (dialog.done as () => void)())]);

    switch (dialog.kind) {
      case 'preCombat': {
        const { attacker, defender, offenceResult, defenceResult } = dialog.ask;
        return panel(`${attacker}, strength ${offenceResult}, against ${defender}, strength ${defenceResult}`, [
          button('cancel', 'Back', () => dialog.done(false)),
          button('attack', `Attack: ${offenceResult} against ${defenceResult}`, () => dialog.done(true)),
        ]);
      }
      case 'father': {
        const { title, fathers } = dialog.ask;
        const f = fathers[offset];
        const later = button('later', 'Decide later', () => dialog.done(null));
        if (!f) return panel(title, [later]);
        const next = (offset + 1) % fathers.length;
        return panel(`${title} · ${f.name} (${f.kind}) · ${f.description}`, [
          later,
          ...(fathers.length > 1 ? [button('next', `Next: ${fathers[next].name}`, () => go({ offset: next }))] : []),
          button('choose', `Choose ${f.name}`, () => dialog.done(offset)),
        ]);
      }
      case 'goods':
        return goods(dialog, here, offset, { button, panel, more, go });
      case 'endTurn': {
        const { text, units, cancel } = dialog.ask;
        return panel(`${text} · Units waiting: ${units.length}`, [
          button('cancel', cancel ?? 'Cancel', () => dialog.done({ status: 'cancel' })),
          button('end', 'End turn', () => dialog.done({ status: 'ok' })),
        ]);
      }
      case 'names': {
        const { title, text, fields, ok, cancel } = dialog.ask;
        const names = fields.map((f) => f.value);
        return panel(`${title} · ${text} · ${fields.map((f) => `${f.label} ${f.value}`).join(' · ')}`, [
          button('cancel', cancel ?? 'Cancel', () => dialog.done(null)),
          button(
            'accept',
            ok ?? 'OK',
            () => dialog.done(names),
            names.every((n) => n.trim() !== ''),
          ),
        ]);
      }
      case 'negotiation':
        return negotiation(dialog, here?.treaty ?? null, offset, { button, panel, more, go });
      case 'choice': {
        // The Go To list; Europe's own is switch-trade.ts, and any other choice switch-colony.ts.
        const { text, choices, cancel, onlyMine } = dialog.ask;
        if (onlyMine === undefined) return null;
        const places = choices.flatMap((c, index) =>
          !c.enabled || c.cancel || (c.foreign && !here?.allPorts) ? [] : [{ index, label: c.text }],
        );
        const toggle = button('filter', here?.allPorts ? onlyMine : 'Show all destinations', () =>
          go({ offset: 0, allPorts: !here?.allPorts }),
        );
        return panel(text, [
          button('cancel', cancel ?? 'Cancel', () => dialog.done(null)),
          ...places
            .slice(offset, offset + size)
            .map((p) => button('place-' + p.index, p.label, () => dialog.done(p.index))),
          ...more(places.length),
          ...(choices.some((c) => c.foreign && c.enabled && !c.cancel) ? [toggle] : []),
        ]);
      }
      case 'declaration':
        return panel(dialog.ask.title, [button('close', 'Continue', () => dialog.done(true))]);
      case 'warehouse':
        // Its levels are typed: the ordinary dialog edits them, and here it can be left as it was.
        return panel(dialog.ask.title, [button('close', 'Close without changes', () => dialog.done(null))]);
      case 'tilePanel':
        return told([dialog.event.title, ...dialog.event.rows.map((r) => `${r.label} ${r.value}`)]);
      case 'indianSettlement':
        return told([dialog.event.name, dialog.event.kind, dialog.event.tension]);
      case 'workProduction':
        return told([dialog.event.title, `${dialog.event.finalResult} ${dialog.event.result}`]);
      case 'colopedia':
        return told([dialog.event.name, dialog.event.description]);
      case 'highScores':
        return told([dialog.event.text ?? 'High scores']);
      case 'messages': {
        const { title, messages, ok } = dialog.event;
        const last = offset + 1 >= messages.length;
        const close = button('ok', ok, () => dialog.done());
        const text = [offset ? null : title, `${offset + 1} of ${messages.length}`, messages[offset]?.text];
        return panel(
          text.filter(Boolean).join(' · '),
          last
            ? [close, button('first', 'First message', () => go({ offset: 0 }))]
            : [button('next', 'Next message', () => go({ offset: offset + 1 })), close],
        );
      }
      case 'findSettlement':
      case 'tradeRoutes':
      case 'options':
      case 'report':
        return told([dialog.event.title]);
      // Answered by switch-colony.ts, but for a text field that whoever opened it types into.
      case 'colony':
      case 'confirm':
      case 'input':
      case 'event':
      case 'information':
      case 'error':
      case 'eventPanel':
      // Answered by switch-trade.ts.
      case 'europe':
      case 'amount':
        return null;
      default: {
        // A new kind of dialog does not compile until it is given a switch answer above.
        const unanswered: never = dialog;
        return unanswered;
      }
    }
  };
  return { read };
}

export type Button = (id: string, label: string, run: () => void, enabled?: boolean) => SwitchAction;
export type Panel = (prompt: string, actions: SwitchAction[]) => SwitchContext;

/** Goods to capture or to throw overboard: each press takes a lot or leaves it, and nothing happens until Done. */
function goods(
  dialog: Of<'goods'>,
  here: Page | null,
  offset: number,
  {
    button,
    panel,
    more,
    go,
  }: { button: Button; panel: Panel; more: (n: number) => SwitchAction[]; go: (p: Partial<Page>) => void },
): SwitchContext {
  const { text, max, goods: lots, cancel } = dialog.ask;
  const picked = here?.picked ?? lots.flatMap((g, i) => (g.checked ? [i] : [])).slice(0, max);
  const rows = lots.slice(offset, offset + size).map((g, i) => {
    const index = offset + i;
    const on = picked.includes(index);
    return button(
      'lot-' + index,
      `${index + 1}. ${g.name} × ${g.amount}, ${on ? 'chosen' : 'not chosen'}`,
      () => go({ picked: on ? picked.filter((p) => p !== index) : [...picked, index] }),
      on || picked.length < max,
    );
  });
  return panel(`${text} · Chosen ${picked.length} of ${Math.min(max, lots.length)}`, [
    button('cancel', cancel ?? 'Cancel', () => dialog.done(null)),
    ...rows,
    ...more(lots.length),
    button('done', `Done: ${picked.length} chosen`, () => dialog.done([...picked].sort((a, b) => a - b))),
  ]);
}
