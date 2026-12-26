import { describe, expect, it } from 'vite-plus/test';
import { dialogs } from './dialogs';
import { workerMenu } from './switch-workers';
import { createScanner, scan, type ScanMode } from './switchScanner';
import type { ColonyView } from './webgui';

const person = (id: string) => ({ id, name: 'Colonist', keys: [] });
const tile = (id: string) => ({
  id,
  name: 'Plains',
  at: [4, 3] as [number, number],
  centre: false,
  taken: false,
  natives: false,
  workers: [] as ReturnType<typeof person>[],
});

function setup() {
  const queue = dialogs();
  const calls: string[][] = [];
  const hall = { id: 'hall', name: 'Town hall', capacity: 2, workers: [person('one')], site: false };
  const c = {
    id: 'city',
    name: 'Plymouth',
    readOnly: false,
    tiles: [
      tile('north'),
      { ...tile('centre'), centre: true },
      { ...tile('blocked'), taken: true },
      { ...tile('farm'), workers: [person('two')] },
      { ...tile('claim'), natives: true },
    ],
    buildings: [
      hall,
      { ...hall, id: 'full', capacity: 1, workers: [person('three')] },
      { ...hall, site: true, id: null },
    ],
    outside: { title: 'Outside', units: [person('four')] },
  } as ColonyView;
  let turn = true;
  const menu = workerMenu(
    queue.current,
    () => turn,
    {
      work: (id, place) => calls.push([id, place]),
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
      expect(ids()).toEqual(['open']);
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
    expect(ids()).toEqual(['open']);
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
    expect(ids()).toEqual([]);
    queue.replace('colony', c);
    for (const id of ['open', 'pick-two', 'outside']) pick(id).run();
    const confirm = pick('confirm');
    end();
    confirm.run();
    expect(calls).toEqual([]);
  });
});
