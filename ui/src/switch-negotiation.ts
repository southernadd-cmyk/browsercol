// Meeting another nation with switches: its offer to accept, refuse or change, and offers of our own. A treaty is
// changed one item at a time, then read out whole before it is sent. What can be added, and what cannot be sent,
// are negotiation.tsx's rules, as in the ordinary dialog.
import type { Dialog } from './dialogs';
import {
  ADD_LABELS,
  itemText,
  leftToAdd,
  overdrawn,
  said,
  sendText,
  STANCE_TEXT,
  withItem,
  type Ask,
  type Side,
} from './negotiation';
import type { SwitchAction, SwitchContext } from './switch-panel';
import { size, type Button, type Panel } from './switch-questions';
import type { TradeItem, TradeKind } from './webgui';

/** The treaty being written, and the page of it that is open. */
export interface Treaty {
  items: TradeItem[];
  view: 'edit' | 'side' | 'add' | 'relations' | 'remove' | 'review';
  side: Side;
  kind?: TradeKind;
}

interface Tools {
  button: Button;
  panel: Panel;
  more: (length: number) => SwitchAction[];
  go: (page: { offset: number; treaty?: Treaty }) => void;
}

/** Amounts of gold to offer or ask for: round ones, with all of a treasury that is known. */
function amounts(ask: Ask, side: Side, max: number) {
  const known = side === 'offer' || ask.gold.theirs !== null;
  const round = [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000].filter((n) => n < max);
  return known ? [...round, max] : round;
}

export function negotiation(
  dialog: Extract<Dialog, { kind: 'negotiation' }>,
  treaty: Treaty | null,
  offset: number,
  { button, panel, more, go }: Tools,
): SwitchContext {
  const { ask } = dialog;
  const { other, context, cancellable } = ask;
  /** The first offer cannot be turned down, as in the ordinary dialog. It is ours, still to be sent. */
  const met = context === 'contact' && ask.version === 0;
  const offered = ask.version > 0 || context === 'contact';
  const now = treaty ?? { items: ask.items, view: 'edit', side: 'offer' };
  const { items, view, side } = now;
  const terms = (list: TradeItem[]) => {
    const stance = list.find((i) => i.kind === 'stance');
    return [
      stance && `Relations: ${stance.text}`,
      `We give ${said(list.filter((i) => i.side === 'offer'))}`,
      `They give ${said(list.filter((i) => i.side === 'demand'))}`,
    ];
  };
  const say = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');

  if (offered && !treaty) {
    const cannotPay = items.some((i) => i.side === 'offer' && overdrawn(ask, i));
    return panel(
      say([
        met ? `You have met ${other}. They propose peace` : `${other} makes an offer`,
        ...terms(items),
        cannotPay && 'You cannot afford this',
      ]),
      [
        ...(met ? [] : [button('refuse', 'Refuse', () => dialog.done({ status: 'reject', items }))]),
        button('change', 'Change the offer', () => go({ offset: 0, treaty: now })),
        button('accept', 'Accept', () => dialog.done({ status: met ? 'propose' : 'accept', items }), !cannotPay),
      ],
    );
  }

  const open = (next: Partial<Treaty>) => go({ offset: 0, treaty: { ...now, ...next } });
  const edit = (next: TradeItem[]) => open({ items: next, view: 'edit' });
  const back = (to: Treaty['view'] = 'edit') => button('back', 'Back', () => open({ view: to }));
  const options = (s: Side) =>
    ask.options.filter(
      (o) => o.side === s && (o.max === undefined ? leftToAdd(o, items).length > 0 : amounts(ask, s, o.max).length > 0),
    );
  const giver = side === 'offer' ? 'We give' : `${other} gives`;

  switch (view) {
    case 'side':
      return panel(`${giver}: what?`, [
        back(),
        ...options(side).map((o) =>
          button('kind-' + o.kind, ADD_LABELS[o.kind] ?? o.label, () => open({ view: 'add', kind: o.kind })),
        ),
      ]);
    case 'add': {
      const option = ask.options.find((o) => o.side === side && o.kind === now.kind);
      if (!option) return panel(giver, [back()]);
      const rows: TradeItem[] =
        option.max === undefined
          ? leftToAdd(option, items).map((c) => ({ ...c, kind: option.kind, side }))
          : amounts(ask, side, option.max).map((n) => ({ kind: 'gold', side, key: '', amount: n, text: `Gold ${n}` }));
      const replaced = option.unique && items.find((i) => i.kind === option.kind);
      return panel(say([`${giver}: ${option.label}`, replaced && `This replaces ${itemText(replaced)}`]), [
        back('side'),
        ...rows
          .slice(offset, offset + size)
          .map((item, n) => button('add-' + (offset + n), itemText(item), () => edit(withItem(ask, items, item)))),
        ...more(rows.length),
      ]);
    }
    case 'relations': {
      const without = items.filter((i) => i.kind !== 'stance');
      const choices = ask.options.find((o) => o.kind === 'stance')?.choices ?? [];
      return panel(`Relations now: ${ask.stance.name}`, [
        back(),
        button('stance-none', 'No change', () => edit(without)),
        ...choices.map((c) =>
          button('stance-' + c.key, STANCE_TEXT[c.key] ? `${c.text}: ${STANCE_TEXT[c.key]}` : c.text, () =>
            edit([...without, { kind: 'stance', side: null, key: c.key, amount: 0, text: c.text }]),
          ),
        ),
      ]);
    }
    case 'remove': {
      const rows = items.filter((i) => i.kind !== 'stance');
      return panel('Take out of the treaty', [
        back(),
        ...rows
          .slice(offset, offset + size)
          .map((item, n) =>
            button('remove-' + (offset + n), `${item.side === 'offer' ? 'Ours' : 'Theirs'}: ${itemText(item)}`, () =>
              edit(items.filter((i) => i !== item)),
            ),
          ),
        ...more(rows.length),
      ]);
    }
    case 'review':
      return panel(say(['Send this?', ...terms(items)]), [
        back(),
        button('send', sendText(ask, offered), () => dialog.done({ status: 'propose', items })),
      ]);
    case 'edit': {
      const broke = items.find((i) => overdrawn(ask, i));
      const why = broke && `${broke.side === 'offer' ? ask.nation : other} cannot pay ${broke.amount} gold`;
      const leave = offered
        ? button('back', 'Back to their offer', () => go({ offset: 0, treaty: undefined }))
        : button('leave', 'Leave without an offer', () =>
            dialog.done(cancellable ? { status: 'reject', items } : null),
          );
      return panel(say([offered ? 'Your counter-offer' : `Your offer to ${other}`, ...terms(items), why]), [
        leave,
        ...(options('offer').length > 0
          ? [button('give', 'We give…', () => open({ view: 'side', side: 'offer' }))]
          : []),
        ...(options('demand').length > 0
          ? [button('ask', 'They give…', () => open({ view: 'side', side: 'demand' }))]
          : []),
        // A first meeting keeps peace in the treaty.
        ...(context !== 'contact' && ask.options.some((o) => o.kind === 'stance' && o.choices.length > 0)
          ? [button('relations', 'Relations', () => open({ view: 'relations' }))]
          : []),
        ...(items.some((i) => i.kind !== 'stance')
          ? [button('remove', 'Take something out', () => open({ view: 'remove' }))]
          : []),
        button('review', 'Review and send', () => open({ view: 'review' }), !why && items.length > 0),
      ]);
    }
  }
}
