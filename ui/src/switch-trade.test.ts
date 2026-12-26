import { describe, expect, it } from 'vite-plus/test';
import { dialogs } from './dialogs';
import { showEurope } from './europe-client';
import { europe } from './europe-fixture';
import { tradeMenu } from './switch-trade';
import { createScanner, scan, type ScanMode } from './switchScanner';

function setup(event = europe) {
  const queue = dialogs();
  let turn = true;
  const calls: (string | boolean | number)[][] = [];
  const menu = tradeMenu(
    queue.current,
    () => turn,
    {
      buy: (goods, ship, ask) => calls.push(['buy', goods, ship, ask]),
      sell: (goods, ship, ask, stack) => calls.push(['sell', goods, ship, ask, stack]),
    },
    () => undefined,
  );
  queue.subscribe(menu.reset);
  showEurope(queue, event);
  const read = () => {
    const d = queue.current();
    if (d?.kind !== 'europe' && d?.kind !== 'amount') throw new Error('No trade panel');
    return menu.read(d);
  };
  const buttons = () => read().actions.filter((a) => a.enabled);
  const ids = () => buttons().map((a) => a.id.slice('trade-'.length));
  const pick = (id: string) => {
    const choice = buttons().find((a) => a.id === 'trade-' + id);
    if (!choice) throw new Error('Missing ' + id);
    return choice;
  };
  const use = (mode: ScanMode, id: string) => {
    const options = buttons();
    let state = createScanner(mode, options.length);
    expect(scan(state, { type: 'enter' }).selected).toBeNull();
    for (let i = 0; i < options.length; i++) {
      state = scan(state, { type: mode === 'manual' ? 'space' : 'tick' }).state;
      if (options[state.index].id !== 'trade-' + id) continue;
      const result = scan(state, { type: 'enter' });
      expect(result.selected).toBe(i);
      options[i].run();
      return;
    }
    throw new Error('Cannot scan to ' + id);
  };
  const end = () => {
    turn = false;
  };
  return { queue, read, ids, pick, use, calls, end };
}

const amount = {
  text: 'How many?',
  type: null,
  name: 'Tools',
  keys: [],
  values: [0, 10, 10, 20, 30, 40, 50, 100],
  value: 20,
  max: 45,
  ok: 'OK',
  cancel: 'Cancel',
};

describe('Europe market with switches', () => {
  it('shows prices without a ship, cycles in small pages and closes the panel', () => {
    const { queue, ids, pick, read, calls } = setup({ ...europe, inPort: [] });
    expect(ids()).toEqual(['close', 'prices']);
    pick('prices').run();
    const first = read().prompt;
    pick('more').run();
    expect(read().prompt).not.toBe(first);
    for (let i = 4; i < europe.market.length; i += 4) pick('more').run();
    expect(read().prompt).toBe(first);
    pick('back').run();
    pick('close').run();
    expect(queue.current()).toBeNull();
    expect(calls).toEqual([]);
  });

  it('reviews a purchase in both modes, filters boycotts and never buys on Back or a second press', () => {
    const market = [{ ...europe.market[0], enabled: false }, europe.market[1]];
    for (const mode of ['auto', 'manual'] as const) {
      const { use, calls, pick, ids, read } = setup({ ...europe, market });
      for (const id of ['ships', 'ship-1', 'buy']) use(mode, id);
      expect(ids()).toEqual(['back', 'goods-0']);
      use(mode, 'goods-0');
      expect(read().prompt?.includes(market[1].buy + ' each')).toBe(true);
      const old = pick('review');
      use(mode, 'back');
      old.run();
      expect(calls).toEqual([]);
      use(mode, 'goods-0');
      const once = pick('review');
      use(mode, 'review');
      once.run();
      expect(calls).toEqual([['buy', market[1].id, europe.inPort[1].id, true]]);
    }
  });

  it('sells only the selected stack and excludes passengers and unavailable cargo', () => {
    const carrier = europe.inPort[0];
    const cargo = carrier.cargo ?? [];
    const stack = cargo[0];
    const entries = [...cargo, { ...stack, boycotted: true }, { ...stack, amount: 17 }];
    const { ids, pick, calls } = setup({ ...europe, inPort: [{ ...carrier, cargo: entries }] });
    for (const id of ['ships', 'ship-0', 'sell']) pick(id).run();
    expect(ids()).toEqual(['back', 'goods-0', 'goods-1', 'goods-2']);
    expect(pick('goods-2').label.includes('17')).toBe(true);
    pick('goods-2').run();
    expect(calls).toEqual([]);
    pick('review').run();
    expect(calls).toEqual([['sell', stack.id, carrier.id, true, 17]]);
  });

  it('drops an old quote on a same-id refresh, on a covering dialog and at turn end', () => {
    const { queue, pick, calls, end, ids } = setup();
    const review = () => {
      for (const id of ['ships', 'ship-0', 'buy', 'goods-0']) pick(id).run();
      return pick('review');
    };
    const first = review();
    const before = queue.current()?.id;
    showEurope(queue, { ...europe, market: europe.market.slice(1) });
    expect(queue.current()?.id).toBe(before);
    first.run();
    const second = review();
    queue.show('europe', europe);
    second.run();
    pick('close').run();
    const third = review();
    end();
    third.run();
    expect(ids()).toEqual(['close']);
    expect(calls).toEqual([]);
  });

  it('uses bounded quantities, puts Back before confirmation and leaves cancellation available', async () => {
    const { queue, ids, pick, use } = setup();
    const reply = queue.ask('amount', amount);
    expect(ids()).toEqual(['cancel', 'amount-10', 'amount-20', 'amount-30', 'amount-40', 'more']);
    use('manual', 'more');
    expect(ids()).toEqual(['cancel', 'amount-1', 'amount-45', 'more']);
    use('manual', 'amount-45');
    const stale = pick('confirm');
    use('manual', 'back');
    stale.run();
    use('manual', 'amount-1');
    use('manual', 'confirm');
    expect(await reply).toBe(1);
    const next = queue.ask('amount', { ...amount, max: 0 });
    expect(ids()).toEqual(['cancel']);
    use('auto', 'cancel');
    expect(await next).toBeNull();
  });

  it('keeps Back on later pages and never trades from an old quantity review', async () => {
    const fleet = Array.from({ length: 5 }, (_, i) => ({ ...europe.inPort[0], id: 'ship:' + i }));
    const { queue, pick, calls, end, ids } = setup({ ...europe, inPort: fleet });
    for (const id of ['ships', 'more', 'ship-4', 'buy', 'more', 'goods-4', 'back']) pick(id).run();
    expect(ids().includes('goods-4')).toBe(true);
    pick('back').run();
    pick('back').run();
    expect(ids()).toEqual(['back', 'ship-4', 'more']);
    const reply = queue.ask('amount', amount);
    pick('amount-20').run();
    const yes = pick('confirm');
    end();
    yes.run();
    pick('cancel').run();
    expect(await reply).toBeNull();
    expect(calls).toEqual([]);
  });
});
