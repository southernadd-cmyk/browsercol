import { describe, expect, it } from 'vite-plus/test';
import { colonist as person, jamestown, goods, tile } from './colony-fixture';
import { dialogs } from './dialogs';
import { workerMenu } from './switch-workers';
import { createScanner, scan, type ScanMode } from './switchScanner';
import type { ColonyView } from './webgui';

function setup() {
  const queue = dialogs();
  const calls: string[][] = [];
  const hall = { ...jamestown.buildings[0], id: 'hall', capacity: 2, workers: [person('one')] };
  const c: ColonyView = {
    ...jamestown,
    readOnly: false,
    tiles: [
      tile(0, 0, { id: 'north' }),
      tile(1, 1, { id: 'centre', centre: true }),
      tile(2, 0, { id: 'blocked', taken: true }),
      tile(0, 1, { id: 'farm', workers: [person('two')] }),
      tile(1, 0, { id: 'claim', natives: true }),
    ],
    buildings: [
      hall,
      { ...hall, id: 'full', capacity: 1, workers: [person('three')] },
      { ...hall, site: true, id: null },
    ],
    outside: { title: 'Outside', units: [person('four')] },
  };
  let turn = true;
  const menu = workerMenu(
    queue.current,
    () => turn,
    {
      work: (id, place) => calls.push([id, place]),
      changeWork: (id, goods) => calls.push(['goods', id, goods]),
      setQueue: (id, types) => calls.push(['queue', id, ...types]),
      putOutside: (id) => calls.push([id]),
    },
    () => undefined,
  );
  queue.subscribe(menu.reset);
  queue.show('colony', c);
  const read = () => {
    const d = queue.current();
    if (d?.kind !== 'colony') throw new Error('No colony');
    return menu.read(d, { key: 'root', blocked: false, actions: [] });
  };
  const buttons = () => read().actions.filter((a) => a.enabled);
  const ids = () => buttons().map((a) => a.id.slice('worker-'.length));
  const pick = (id: string) => {
    const choice = buttons().find((a) => a.id === 'worker-' + id);
    if (!choice) throw new Error('Missing ' + id);
    return choice;
  };
  const use = (mode: ScanMode, id: string) => {
    const options = buttons();
    let state = createScanner(mode, options.length);
    expect(scan(state, { type: 'enter' }).selected).toBeNull();
    for (let i = 0; i < options.length; i++) {
      state = scan(state, { type: mode === 'manual' ? 'space' : 'tick' }).state;
      if (options[state.index].id !== 'worker-' + id) continue;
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
  return { c, queue, calls, ids, pick, use, read, end };
}

describe('colony worker scanning', () => {
  it('moves through the normal work command only after explicit confirmation in either mode', () => {
    for (const mode of ['auto', 'manual'] as const) {
      const { use, ids, pick, calls, read } = setup();
      for (const id of ['open', 'pick-four', 'tiles']) use(mode, id);
      expect(ids()).toEqual(['back', 'pick-north', 'pick-claim']);
      use(mode, 'pick-claim');
      expect(read().prompt?.includes('Native land')).toBe(true);
      const old = pick('confirm');
      use(mode, 'back');
      old.run();
      expect(calls).toEqual([]);
      use(mode, 'pick-north');
      const confirm = pick('confirm');
      use(mode, 'confirm');
      confirm.run();
      expect(calls).toEqual([['four', 'north']]);
      expect(ids()).toEqual(['open', 'production']);
    }
  });

  it('omits sites and full buildings, and offers outside only for someone at work', () => {
    const { pick, calls, ids } = setup();
    for (const id of ['open', 'pick-four']) pick(id).run();
    expect(ids()).toEqual(['back', 'tiles', 'buildings']);
    pick('buildings').run();
    expect(ids()).toEqual(['back', 'pick-hall']);
    for (const id of ['pick-hall', 'confirm', 'open', 'pick-two', 'outside', 'confirm']) pick(id).run();
    expect(calls).toEqual([['four', 'hall'], ['two']]);
  });

  it('invalidates confirmation on a same-id refresh and does not change a read-only colony', () => {
    const { queue, pick, calls, ids, c } = setup();
    for (const id of ['open', 'pick-two', 'buildings', 'pick-hall']) pick(id).run();
    const old = pick('confirm');
    queue.replace('colony', { ...c, buildings: [] }, () => true, true);
    old.run();
    expect(ids()).toEqual(['open', 'production']);
    expect(calls).toEqual([]);
    const fresh = setup();
    fresh.queue.replace('colony', { ...fresh.c, readOnly: true });
    expect(fresh.ids()).toEqual([]);
  });

  it('pages a long list without losing Back or confusing workers with the same name', () => {
    const { queue, pick, c, ids, calls } = setup();
    queue.replace('colony', { ...c, outside: { ...c.outside, units: [person('four'), person('five')] } });
    pick('open').run();
    expect(ids().length).toBe(6);
    pick('more').run();
    expect(ids()).toEqual(['back', 'pick-five', 'more']);
    for (const id of ['pick-five', 'tiles', 'pick-north', 'confirm']) pick(id).run();
    expect(calls).toEqual([['five', 'north']]);
  });

  it('keeps an empty colony escapable and refuses a move after the turn ends', () => {
    const { queue, c, calls, pick, end, ids } = setup();
    queue.replace('colony', { ...c, tiles: [], buildings: [], outside: { ...c.outside, units: [] } });
    expect(ids()).toEqual(['production']);
    queue.replace('colony', c);
    for (const id of ['open', 'pick-two', 'outside']) pick(id).run();
    const confirm = pick('confirm');
    end();
    confirm.run();
    expect(calls).toEqual([]);
  });
});

describe('production scanning', () => {
  it('offers only alternative goods and sends one confirmed change in either scan mode', () => {
    for (const mode of ['auto', 'manual'] as const) {
      const { c, queue, use, pick, ids, calls, read } = setup();
      const choices = [goods('grain', 3), goods('cotton', 2)];
      const worker = { ...person('two'), work: choices[0].type, choices };
      queue.replace('colony', { ...c, tiles: [tile(0, 0, { workers: [worker] })] });
      for (const id of ['open', 'pick-two', 'goods']) use(mode, id);
      expect(ids()).toEqual(['back', 'pick-model.goods.cotton']);
      use(mode, 'pick-model.goods.cotton');
      expect(read().prompt?.includes('2 per turn')).toBe(true);
      const old = pick('confirm');
      use(mode, 'back');
      old.run();
      expect(calls).toEqual([]);
      use(mode, 'pick-model.goods.cotton');
      const confirm = pick('confirm');
      use(mode, 'confirm');
      confirm.run();
      expect(calls).toEqual([['goods', 'two', 'model.goods.cotton']]);
    }
  });

  it('reads signed output and appends only available buildings and units after review', () => {
    for (const key of ['buildings', 'units'] as const) {
      const { c, calls, ids, read, use } = setup();
      const option = c.queue[key][0];
      use('manual', 'production');
      expect(read().prompt?.includes('+4')).toBe(true);
      expect(read().prompt?.includes('-3')).toBe(true);
      use('manual', key);
      expect(ids()).toEqual(['back', 'pick-' + option.type]);
      use('manual', 'pick-' + option.type);
      use('manual', 'back');
      expect(calls).toEqual([]);
      use('manual', 'pick-' + option.type);
      use('manual', 'confirm');
      expect(calls).toEqual([['queue', c.id, c.queue.queue[0].type, option.type]]);
    }
  });

  it('moves or removes a single row, keeping repeated units and enforcing the boundaries', () => {
    for (const action of ['up', 'remove', 'down'] as const) {
      const { c, queue, pick, calls, ids } = setup();
      const unit = c.queue.units[0];
      const building = c.queue.queue[0];
      const entries = [unit, building, unit];
      queue.replace('colony', { ...c, queue: { ...c.queue, queue: entries } });
      const index = action === 'up' ? 2 : action === 'down' ? 0 : 1;
      for (const id of ['production', 'queue', 'pick-' + index]) pick(id).run();
      expect(ids().includes('up')).toBe(index > 0);
      expect(ids().includes('down')).toBe(index < 2);
      pick(action).run();
      expect(calls).toEqual([]);
      pick('confirm').run();
      const expected = {
        up: [unit, unit, building],
        down: [building, unit, unit],
        remove: [unit, unit],
      };
      expect(calls).toEqual([['queue', c.id, ...expected[action].map((b) => b.type)]]);
      expect(entries).toEqual([unit, building, unit]);
    }
  });

  it('rejects stale edits after a refresh or turn end and permits starting an empty queue', () => {
    const { c, queue, pick, calls, ids, end } = setup();
    for (const id of ['production', 'queue', 'pick-0', 'remove']) pick(id).run();
    const old = pick('confirm');
    queue.replace('colony', { ...c, queue: { ...c.queue, queue: [] } }, () => true, true);
    old.run();
    pick('production').run();
    expect(ids()).toEqual(['back', 'buildings', 'units']);
    pick('units').run();
    pick('pick-' + c.queue.units[0].type).run();
    const confirm = pick('confirm');
    end();
    confirm.run();
    expect(calls).toEqual([]);
    expect(ids()).toEqual([]);
  });

  it('cycles through net output without sending orders', () => {
    const { c, queue, pick, read, calls } = setup();
    const production = [...c.production, goods('tools', 1), goods('ore', 3), goods('cotton', 7), goods('bells', 0)];
    queue.replace('colony', { ...c, production });
    pick('production').run();
    const first = read().prompt;
    pick('more').run();
    expect(read().prompt?.includes('Cotton +7')).toBe(true);
    expect(read().prompt?.includes('Bells')).toBe(false);
    pick('more').run();
    expect(read().prompt).toBe(first);
    expect(calls).toEqual([]);
  });
});
