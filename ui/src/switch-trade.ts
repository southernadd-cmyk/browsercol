import type { Dialog } from './dialogs';
import type { EuropeButtons } from './europe-client';
import type { SwitchAction, SwitchContext } from './switch-panel';

type Europe = Extract<Dialog, { kind: 'europe' }>;
type Amount = Extract<Dialog, { kind: 'amount' }>;
type Destination = Extract<Dialog, { kind: 'choice' }>;
type Quote = { id: string; label: string; stack: number };
type Page = {
  offset: number;
  prices?: boolean;
  ship?: number;
  sailing?: boolean;
  allPorts?: boolean;
  destination?: number;
  side?: 'buy' | 'sell' | 'board' | 'leave';
  passenger?: number;
  quote?: Quote;
  quantity?: number;
};

const size = 4;

function offers(e: Europe['event'], ship: number, side: 'buy' | 'sell'): Quote[] {
  if (side === 'buy') {
    return e.market
      .filter((g) => g.enabled)
      .map((g) => ({ id: g.id, label: g.name + ' · ' + g.buy + ' each', stack: 0 }));
  }
  const rows: Quote[] = [];
  // A ship can have multiple stacks of the same type. Zero would sell the entire type.
  for (const [i, c] of (e.inPort[ship].cargo ?? []).entries()) {
    if (c.kind !== 'goods' || c.boycotted || c.amount <= 0) continue;
    const goods = e.market.find((g) => g.id === c.id);
    if (!goods?.enabled) continue;
    const label = i + 1 + '. ' + c.name + ' × ' + c.amount + ' · ' + goods.sell + ' each before tax';
    rows.push({ id: c.id, label, stack: c.amount });
  }
  return rows;
}

// A market refresh preserves the dialog id, not its prices, cargo or ship list.
// Invalidate the review on every replacement, including a question over the panel.
export function tradeMenu(
  current: () => Dialog | null,
  ourTurn: () => boolean,
  moves: Pick<EuropeButtons, 'buy' | 'sell' | 'board' | 'leave' | 'sail'>,
  draw: () => void,
) {
  let page: Page | null = null;
  const reset = () => {
    page = null;
  };
  const read = (dialog: Europe | Amount | Destination): SwitchContext => {
    const here = page;
    const go = (next: Page | null) => {
      page = next;
      draw();
    };
    const button = (id: string, label: string, run: () => void, enabled = true): SwitchAction => ({
      id: 'trade-' + id,
      label,
      enabled,
      run: () => {
        if (enabled && current() === dialog && page === here) run();
      },
    });
    const panel = (prompt: string, actions: SwitchAction[]): SwitchContext => ({
      key: JSON.stringify(['trade', dialog.id, dialog.kind, here, prompt]),
      blocked: false,
      prompt,
      actions,
    });
    const back = (parent: Page | null) => button('back', 'Back', () => go(parent));
    const offset = here?.offset ?? 0;
    const more = (length: number) => {
      if (length <= size) return [];
      const next = offset + size >= length ? 0 : offset + size;
      return [button('more', next ? 'More' : 'First page', () => go({ ...here, offset: next }))];
    };
    const home = { offset: 0 };
    if (dialog.kind === 'choice') {
      const { text, choices, cancel, onlyMine } = dialog.ask;
      const stop = button('cancel', cancel ?? 'Cancel', () => dialog.done(null));
      if (!ourTurn() || onlyMine === undefined) return panel(text, [stop]);
      // The engine expects the original index, not the position after filtering or paging.
      const ports = choices.flatMap((c, index) => {
        if (!c.enabled || c.cancel || (c.foreign && !here?.allPorts)) return [];
        const turns = c.turns === undefined ? '' : ' · ' + c.turns + (c.turns === 1 ? ' turn' : ' turns');
        return [{ index, label: c.text + turns }];
      });
      const selected = here?.destination;
      const list = { offset, allPorts: here?.allPorts };
      if (selected !== undefined) {
        const port = ports.find((p) => p.index === selected);
        if (!port) return panel(text, [stop]);
        const confirm = () => {
          if (ourTurn()) dialog.done(selected);
        };
        return panel(text, [back(list), stop, button('confirm', 'Sail to ' + port.label, confirm)]);
      }
      const rows = ports.slice(offset, offset + size).map((p) => {
        return button('port-' + p.index, p.label, () => go({ ...list, destination: p.index }));
      });
      const filter = () => go({ ...home, allPorts: !here?.allPorts });
      const toggle = button('filter', here?.allPorts ? onlyMine : 'Show all destinations', filter);
      const extra = choices.some((c) => c.foreign && c.enabled && !c.cancel) ? [toggle] : [];
      return panel(text, [stop, ...rows, ...more(ports.length), ...extra]);
    }
    if (dialog.kind === 'amount') {
      const { text, name, max, value, values, cancel } = dialog.ask;
      const goods = name ?? 'goods';
      const stop = button('cancel', cancel ?? 'Cancel', () => dialog.done(null));
      if (!ourTurn()) return panel(text, [stop]);
      const amount = here?.quantity;
      if (amount !== undefined) {
        const accept = button('confirm', 'Confirm ' + amount, () => {
          if (ourTurn()) dialog.done(amount);
        });
        const review = text + ' · ' + amount + ' ' + goods + '?';
        return panel(review, [back({ offset }), stop, accept]);
      }
      const presets = new Set([...values, value ?? 0, 1, max]);
      const numbers = [...presets].filter((n) => Number.isInteger(n) && n > 0 && n <= max);
      const options = numbers.slice(offset, offset + size).map((n) => {
        return button('amount-' + n, String(n), () => go({ offset, quantity: n }));
      });
      return panel(text + ' · ' + goods + ' · Maximum ' + max, [stop, ...options, ...more(numbers.length)]);
    }

    const e = dialog.event;
    const close = button('close', 'Return to map', () => dialog.done());
    if (!ourTurn()) return panel(e.title, [close]);
    if (!here) {
      const count = e.inPort.length;
      return panel(e.title + ' · Ships in port: ' + count, [
        close,
        button('prices', 'Market prices', () => go({ ...home, prices: true }), e.market.length > 0),
        button('ships', 'Ships in port', () => go(home), count > 0),
      ]);
    }
    const { ship, side, quote } = here;
    if (here.prices) {
      const lines = e.market.slice(offset, offset + size).map((g) => {
        const price = g.enabled ? 'buy ' + g.buy + ', sell ' + g.sell : 'unavailable';
        return g.name + ': ' + price;
      });
      return panel('Per unit · ' + lines.join(' · '), [back(null), ...more(e.market.length)]);
    }
    if (ship === undefined) {
      const ships = e.inPort.slice(offset, offset + size).map((u, i) => {
        const index = offset + i;
        return button('ship-' + index, index + 1 + '. ' + u.name, () => go({ ...home, ship: index }));
      });
      return panel(e.headings.inPort, [back(null), ...ships, ...more(e.inPort.length)]);
    }
    const carrier = e.inPort[ship];
    const name = ship + 1 + '. ' + carrier.name;
    const port = { offset: Math.floor(ship / size) * size };
    const passengers = (carrier.cargo ?? []).filter((entry) => entry.kind === 'unit');
    if (here.sailing) {
      const depart = () => {
        if (!ourTurn() || carrier.repair) return;
        reset();
        draw();
        // The engine asks about an assigned route, the destination and anyone left on the docks.
        moves.sail(carrier.id);
      };
      return panel(name + ' · ' + e.headings.toAmerica + '?', [
        back({ ...home, ship }),
        button('depart', 'Choose destination for ' + name, depart),
      ]);
    }
    if (!side) {
      const board = () => go({ ...home, ship, side: 'board' });
      const leave = () => go({ ...home, ship, side: 'leave' });
      return panel(name, [
        back(port),
        button('buy', 'Buy goods', () => go({ ...home, ship, side: 'buy' }), offers(e, ship, 'buy').length > 0),
        button('sell', 'Sell cargo', () => go({ ...home, ship, side: 'sell' }), offers(e, ship, 'sell').length > 0),
        button('board', 'Board ship', board, carrier.cargo !== undefined && e.docks.length > 0),
        button('leave', 'Go ashore', leave, passengers.length > 0),
        button('sail', e.buttons.sail, () => go({ ...home, ship, sailing: true }), !carrier.repair),
      ]);
    }
    if (side === 'board' || side === 'leave') {
      const boarding = side === 'board';
      const units = boarding ? e.docks : passengers;
      const selected = here.passenger;
      if (selected === undefined) {
        const rows = units.slice(offset, offset + size).map((u, i) => {
          const index = offset + i;
          return button('unit-' + index, index + 1 + '. ' + u.name, () => go({ ...here, passenger: index }));
        });
        const route = boarding ? e.headings.docks + ' → ' + name : name + ' → ' + e.headings.docks;
        return panel(route, [back({ ...home, ship }), ...rows, ...more(units.length)]);
      }
      const unit = units[selected];
      const person = selected + 1 + '. ' + unit.name;
      // Speak the whole move on the scan stop, not just in the visible prompt.
      const action = boarding ? 'Board ' + person + ' on ' + name : 'Take ' + person + ' off ' + name;
      const confirm = () => {
        if (!ourTurn()) return;
        reset();
        draw();
        if (boarding) moves.board(unit.id, carrier.id);
        else moves.leave(unit.id);
      };
      return panel(action + '?', [back({ ship, side, offset }), button('confirm', action, confirm)]);
    }
    const verb = side === 'buy' ? 'Buy' : 'Sell';
    if (quote) {
      const submit = () => {
        if (!ourTurn()) return;
        reset();
        draw();
        // Ask for an amount just as a click does. Capacity, gold and tax stay with the engine.
        if (side === 'buy') moves.buy(quote.id, carrier.id, true);
        else moves.sell(quote.id, carrier.id, true, quote.stack);
      };
      return panel(verb + ' · ' + name + ' · ' + quote.label + '?', [
        back({ ship, side, offset }),
        button('review', 'Choose amount', submit),
      ]);
    }
    const items = offers(e, ship, side);
    const choices = items
      .slice(offset, offset + size)
      .map((item, i) => button('goods-' + (offset + i), item.label, () => go({ ...here, quote: item })));
    return panel(verb + ' · ' + name, [back({ ...home, ship }), ...choices, ...more(items.length)]);
  };
  return { read, reset };
}
