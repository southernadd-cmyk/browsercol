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
      board: (unit, ship) => calls.push(['board', unit, ship]),
      leave: (unit) => calls.push(['leave', unit]),
      sail: (ship) => calls.push(['sail', ship]),
    },
    () => undefined,
  );
  queue.subscribe(menu.reset);
  showEurope(queue, event);
  const read = () => {
    const d = queue.current();
    if (d?.kind !== 'europe' && d?.kind !== 'amount' && d?.kind !== 'choice') throw new Error('No trade panel');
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

  it('reviews the dock passenger and the chosen ship before boarding in both scan modes', () => {
    const docks = Array.from({ length: 5 }, (_, i) => ({ ...europe.docks[0], id: 'dock:' + i }));
    const fleet = Array.from({ length: 5 }, (_, i) => ({ ...europe.inPort[0], id: 'ship:' + i, cargo: [] }));
    for (const mode of ['auto', 'manual'] as const) {
      const { use, pick, calls, ids } = setup({ ...europe, docks, inPort: fleet });
      for (const id of ['ships', 'more', 'ship-4', 'board', 'more', 'unit-4']) use(mode, id);
      const old = pick('confirm');
      expect(old.label.includes('5. ' + docks[4].name)).toBe(true);
      expect(old.label.includes('5. ' + fleet[4].name)).toBe(true);
      use(mode, 'back');
      old.run();
      expect(ids()).toEqual(['back', 'unit-4', 'more']);
      use(mode, 'unit-4');
      expect(calls).toEqual([]);
      const once = pick('confirm');
      use(mode, 'confirm');
      once.run();
      expect(calls).toEqual([['board', docks[4].id, fleet[4].id]]);
      expect(ids()).toEqual(['close', 'prices', 'ships']);
    }
  });

  it('takes only passengers off the chosen ship and never offers a stack or a unit from another ship', () => {
    const ship = europe.inPort[0];
    const cargo = ship.cargo ?? [];
    const unit = cargo.find((entry) => entry.kind === 'unit');
    if (!unit) throw new Error('No passenger in fixture');
    const other = { ...unit, id: 'other' };
    const first = { ...ship, cargo: [{ ...unit, id: 'on-first' }] };
    const second = { ...ship, id: 'second', cargo: [cargo[0], unit, cargo[1], other] };
    for (const mode of ['auto', 'manual'] as const) {
      const { ids, use, calls, pick } = setup({ ...europe, docks: [], inPort: [first, second] });
      for (const id of ['ships', 'ship-1']) use(mode, id);
      expect(ids().includes('board')).toBe(false);
      use(mode, 'leave');
      expect(ids()).toEqual(['back', 'unit-0', 'unit-1']);
      use(mode, 'unit-1');
      expect(pick('confirm').label.includes('2. ' + other.name)).toBe(true);
      expect(calls).toEqual([]);
      use(mode, 'confirm');
      expect(calls).toEqual([['leave', other.id]]);
    }
  });

  it('offers a return trip only after the engine reports the new position', () => {
    const person = europe.docks[0];
    const empty = { ...europe.inPort[0], cargo: [] };
    const event = { ...europe, docks: [person], inPort: [empty] };
    const { queue, pick, calls, ids } = setup(event);
    const open = () => {
      pick('ships').run();
      pick('ship-0').run();
    };
    open();
    expect(ids().includes('leave')).toBe(false);
    for (const id of ['board', 'unit-0', 'confirm']) pick(id).run();
    open();
    expect(ids().includes('leave')).toBe(false);
    const cargo = [{ ...person, kind: 'unit' as const, amount: 1 }];
    showEurope(queue, { ...event, docks: [], inPort: [{ ...empty, cargo }] });
    open();
    expect(ids().includes('board')).toBe(false);
    for (const id of ['leave', 'unit-0', 'confirm']) pick(id).run();
    expect(calls).toEqual([
      ['board', person.id, empty.id],
      ['leave', person.id],
    ]);
  });

  it('skips empty passenger lists and rejects confirmations after refresh, a covering dialog or turn loss', () => {
    const { queue, pick, ids, calls, end } = setup();
    for (const id of ['ships', 'ship-1']) pick(id).run();
    expect(ids().includes('board')).toBe(false);
    expect(ids().includes('leave')).toBe(false);
    pick('back').run();
    pick('back').run();
    const review = (direction: string) => {
      for (const id of ['ships', 'ship-0', direction, 'unit-0']) pick(id).run();
      return pick('confirm');
    };
    const stale = review('leave');
    const before = queue.current()?.id;
    showEurope(queue, { ...europe, inPort: [{ ...europe.inPort[0], cargo: [] }] });
    expect(queue.current()?.id).toBe(before);
    stale.run();
    const covered = review('board');
    queue.show('europe', europe);
    covered.run();
    pick('close').run();
    const late = review('board');
    end();
    late.run();
    expect(ids()).toEqual(['close']);
    expect(calls).toEqual([]);
  });

  it('reviews the chosen ship once, never on Back, during repairs or from a stale panel', () => {
    const fleet = Array.from({ length: 5 }, (_, i) => ({ ...europe.inPort[0], id: 'ship:' + i }));
    fleet[0] = { ...fleet[0], repair: 'Repair(2)' };
    const event = { ...europe, inPort: fleet };
    for (const mode of ['auto', 'manual'] as const) {
      const { queue, use, pick, ids, calls, end } = setup(event);
      const review = () => {
        for (const id of ['ships', 'more', 'ship-4', 'sail']) use(mode, id);
        expect(ids()).toEqual(['back', 'depart']);
        return pick('depart');
      };
      for (const id of ['ships', 'ship-0']) use(mode, id);
      expect(ids().includes('sail')).toBe(false);
      for (const id of ['back', 'more', 'ship-4', 'sail']) use(mode, id);
      const old = pick('depart');
      use(mode, 'back');
      old.run();
      use(mode, 'back');
      expect(ids()).toEqual(['back', 'ship-4', 'more']);
      use(mode, 'back');
      const stale = review();
      showEurope(queue, { ...event, inPort: [...fleet].reverse() });
      stale.run();
      showEurope(queue, event);
      const once = review();
      expect(calls).toEqual([]);
      use(mode, 'depart');
      once.run();
      expect(calls).toEqual([['sail', fleet[4].id]]);
      const late = review();
      end();
      late.run();
      expect(calls.length).toBe(1);
    }
  });

  it('preserves engine indexes through filtering, paging, review and Back in both modes', async () => {
    const row = { text: 'Port', enabled: true, ok: false, cancel: false, default: false, turns: 2 };
    const choices = [{ ...row, foreign: true }, { ...row, enabled: false }, ...Array.from({ length: 5 }, () => row)];
    const ask = { text: 'Where?', cancel: 'Cancel', onlyMine: 'My colonies', tile: null, object: null, choices };
    for (const mode of ['auto', 'manual'] as const) {
      const { queue, use, ids, pick, calls } = setup();
      const reply = queue.ask('choice', ask);
      expect(ids()).toEqual(['cancel', 'port-2', 'port-3', 'port-4', 'port-5', 'more', 'filter']);
      use(mode, 'more');
      use(mode, 'port-6');
      const old = pick('confirm');
      expect(old.label.includes('2 turns')).toBe(true);
      use(mode, 'back');
      old.run();
      expect(ids()).toEqual(['cancel', 'port-6', 'more', 'filter']);
      use(mode, 'port-6');
      use(mode, 'confirm');
      expect(await reply).toBe(6);
      const again = queue.ask('choice', ask);
      use(mode, 'filter');
      use(mode, 'port-0');
      use(mode, 'cancel');
      expect(await again).toBeNull();
      expect(calls).toEqual([]);
    }
  });

  it('never confirms a replaced destination or a late choice and always leaves Cancel', async () => {
    const row = { text: 'Port', enabled: true, ok: false, cancel: false, default: true };
    const ask = { text: 'Where?', cancel: 'Cancel', onlyMine: 'Mine', tile: null, object: null, choices: [row] };
    const { queue, pick, ids, end } = setup();
    const reply = queue.ask('choice', ask);
    pick('port-0').run();
    const first = pick('confirm');
    pick('cancel').run();
    expect(await reply).toBeNull();
    const next = queue.ask('choice', ask);
    first.run();
    pick('port-0').run();
    const late = pick('confirm');
    end();
    late.run();
    expect(ids()).toEqual(['cancel']);
    pick('cancel').run();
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
