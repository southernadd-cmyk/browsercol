import type { ColonyMoves } from './colony-panel';
import type { Dialog } from './dialogs';
import type { SwitchAction, SwitchContext } from './switch-panel';
import type { ColonyView } from './webgui';

type Colony = Extract<Dialog, { kind: 'colony' }>;
type Place = { id: string; label: string };
type Worker = Place & { outside: boolean; goods: Place[]; current?: string };
type Plan = 'overview' | 'queue' | 'buildings' | 'units';
type Cargo = {
  ship?: number;
  side?: 'load' | 'unload' | 'board' | 'leave';
  stack?: number;
  passenger?: Place;
};
type Page = {
  unit?: Worker;
  group?: 'tiles' | 'buildings' | 'goods';
  plan?: Plan;
  cargo?: Cargo;
  row?: number;
  edit?: { question: string; ids: string[] };
  offset: number;
  destination?: Place;
};

// Keep Back and More in reach, with the same page boundaries in each list.
const pageSize = 4;

function roster(c: ColonyView) {
  const people: Worker[] = [];
  const tiles: Place[] = [];
  const buildings: Place[] = [];
  const add = (workers: ColonyView['outside']['units'], where: string, outside = false) => {
    for (const [i, u] of workers.entries()) {
      const n = workers.length > 1 ? ' ' + (i + 1) : '';
      const options = outside ? [] : (u.choices ?? []);
      const current = options.find((g) => g.type === u.work)?.name;
      const goods = options
        .filter((g) => g.type !== u.work)
        .map((g) => ({ id: g.type, label: g.name + ' · ' + g.amount + ' per turn' }));
      people.push({ id: u.id, label: u.name + n + ' · ' + where, outside, current, goods });
    }
  };
  for (const t of c.tiles) {
    if (t.centre) continue;
    const name = t.name + ' (' + t.at.join(', ') + ')';
    add(t.workers, name);
    if (!t.taken && t.workers.length === 0) {
      tiles.push({ id: t.id, label: name + (t.natives ? ' · Native land' : '') });
    }
  }
  for (const b of c.buildings) {
    if (b.site || b.id === null) continue;
    add(b.workers, b.name);
    const free = b.capacity - b.workers.length;
    if (free > 0) buildings.push({ id: b.id, label: b.name + ' · ' + free + ' free' });
  }
  add(c.outside.units, 'Outside', true);
  return { people, tiles, buildings };
}

// Keep just one menu for the visible colony. Dialog refreshes can reuse the
// numeric id, so bind choices to the actual snapshot, not just the colony id.
export function workerMenu(
  current: () => Dialog | null,
  ourTurn: () => boolean,
  moves: Pick<
    ColonyMoves,
    'work' | 'putOutside' | 'changeWork' | 'setQueue' | 'load' | 'unload' | 'board' | 'leaveShip'
  >,
  draw: () => void,
) {
  let page: Page | null = null;
  const reset = () => {
    page = null;
  };
  const read = (dialog: Colony, root: SwitchContext): SwitchContext => {
    const c = dialog.event;
    if (c.readOnly || !ourTurn()) return root;
    const { people, tiles, buildings } = roster(c);
    const here = page;
    const button = (id: string, label: string, run: () => void, enabled = true): SwitchAction => ({
      id: 'worker-' + id,
      label,
      enabled,
      run: () => {
        if (enabled && ourTurn() && current() === dialog && page === here) run();
      },
    });
    const go = (next: Page | null) => {
      page = next;
      draw();
    };
    const start = { offset: 0 };
    if (!here) {
      const open = button('open', 'Workers', () => go(start), people.length > 0);
      const production = button('production', 'Production', () => go({ ...start, plan: 'overview' }));
      const actions = [...root.actions, open, production];
      if (c.inPort.units.length) {
        actions.push(button('cargo', 'Cargo and passengers', () => go({ ...start, cargo: {} })));
      }
      return { ...root, actions };
    }
    const { unit, group, destination, offset, plan, row, edit } = here;
    const panel = (prompt: string, actions: SwitchAction[]): SwitchContext => ({
      key: JSON.stringify(['workers', dialog.id, c.id, here, prompt]),
      blocked: false,
      prompt,
      actions,
    });
    const back = (next: Page | null) => button('back', 'Back', () => go(next));
    // Bound the number of stops even in a large colony. Keep a way out on every page.
    const list = <T extends Place>(prompt: string, entries: T[], parent: Page | null, select: (p: T) => void) => {
      const end = Math.min(offset + pageSize, entries.length);
      const actions = entries.slice(offset, end).map((p) => button('pick-' + p.id, p.label, () => select(p)));
      if (entries.length > pageSize) {
        actions.push(button('more', 'More', () => go({ ...here, offset: end === entries.length ? 0 : end })));
      }
      return panel(prompt, [back(parent), ...actions]);
    };
    if (here.cargo) {
      const { ship, side, stack, passenger } = here.cargo;
      const ships = c.inPort.units;
      if (ship === undefined) {
        const entries = ships.map((u, i) => ({ id: u.id, label: i + 1 + '. ' + u.name }));
        return list(c.name + ' · Choose a ship', entries, null, (p) => {
          const index = ships.findIndex((u) => u.id === p.id);
          go({ ...start, cargo: { ship: index } });
        });
      }
      const carrier = ships[ship];
      const name = ship + 1 + '. ' + carrier.name;
      const port = { cargo: {}, offset: Math.floor(ship / pageSize) * pageSize };
      const hold = { ...start, cargo: { ship } };
      const stock = c.warehouse.goods.filter((g) => g.amount > 0);
      const aboard = carrier.cargo.goods.filter((g) => g.amount > 0);
      if (!side) {
        const title = carrier.cargo.title;
        const load = () => go({ ...start, cargo: { ship, side: 'load' } });
        const unload = () => go({ ...start, cargo: { ship, side: 'unload' } });
        const board = () => go({ ...start, cargo: { ship, side: 'board' } });
        const leave = () => go({ ...start, cargo: { ship, side: 'leave' } });
        return panel(name + ' · ' + title, [
          back(port),
          button('load', 'Load goods', load, stock.length > 0),
          button('unload', 'Unload goods', unload, aboard.length > 0),
          button('board', 'Board ship', board, c.outside.units.length > 0),
          button('leave', 'Go ashore', leave, carrier.cargo.units.length > 0),
        ]);
      }
      if (side === 'board' || side === 'leave') {
        const boarding = side === 'board';
        const units = boarding ? c.outside.units : carrier.cargo.units;
        const route = boarding ? c.outside.title + ' → ' + name : name + ' → ' + c.outside.title;
        if (!passenger) {
          const rows = units.map((u, i) => ({ id: u.id, label: i + 1 + '. ' + u.name }));
          return list(route, rows, hold, (person) => go({ ...here, cargo: { ship, side, passenger: person } }));
        }
        const confirm = () => {
          reset();
          draw();
          if (boarding) moves.board(passenger.id, carrier.id);
          else moves.leaveShip(passenger.id);
        };
        return panel(passenger.label + ' · ' + route + '?', [
          back({ offset, cargo: { ship, side } }),
          button('confirm', boarding ? 'Confirm boarding' : 'Confirm going ashore', confirm),
        ]);
      }
      // The same goods can occupy several holds. A zero stack would unload the whole type.
      const items = side === 'load' ? stock : aboard;
      const from = side === 'load' ? c.warehouse.title : name;
      const to = side === 'load' ? name : c.warehouse.title;
      if (stack === undefined) {
        const rows = items.map((g, i) => ({ id: String(i), label: i + 1 + '. ' + g.name + ' × ' + g.amount }));
        return list(from + ' → ' + to, rows, hold, (item) => {
          go({ ...here, cargo: { ship, side, stack: Number(item.id) } });
        });
      }
      const item = items[stack];
      const choose = () => {
        reset();
        draw();
        // The same amount request as a Shift-drag. The engine owns space and quantity limits.
        if (side === 'load') moves.load(carrier.id, item.type, true);
        else moves.unload(carrier.id, item.type, item.amount, true);
      };
      const review = from + ' → ' + to + ' · ' + item.name + ' · Available: ' + item.amount;
      return panel(review, [back({ offset, cargo: { ship, side } }), button('amount', 'Choose amount', choose)]);
    }
    if (plan) {
      const q = c.queue;
      const ids = q.queue.map((b) => b.type);
      const home: Page = { plan: 'overview', offset: 0 };
      if (edit) {
        const apply = () => {
          reset();
          draw();
          moves.setQueue(c.id, edit.ids);
        };
        return panel(edit.question, [back({ plan, row, offset }), button('confirm', 'Confirm queue change', apply)]);
      }
      if (plan === 'overview') {
        const net = c.production.filter((g) => g.amount !== 0);
        const end = Math.min(offset + pageSize, net.length);
        const amounts = net.slice(offset, end).map((g) => g.name + ' ' + (g.amount > 0 ? '+' : '') + g.amount);
        const output = amounts.length ? amounts.join(' · ') : 'No net change';
        const actions = [back(null)];
        if (net.length > pageSize) {
          const next = end === net.length ? 0 : end;
          actions.push(button('more', 'More output', () => go({ ...home, offset: next })));
        }
        const first = q.queue[0]?.name ?? 'Empty';
        actions.push(button('queue', 'Build queue: ' + first, () => go({ plan: 'queue', offset: 0 }), ids.length > 0));
        const category = (key: 'buildings' | 'units', label: string) => {
          const available = q[key].some((b) => b.reason === null);
          return button(key, label, () => go({ plan: key, offset: 0 }), available);
        };
        actions.push(category('buildings', 'Add building'), category('units', 'Add unit'));
        return panel(c.name + ' · Net per turn: ' + output, actions);
      }
      if (plan !== 'queue') {
        const items = q[plan].filter((b) => b.reason === null).map((b) => ({ id: b.type, label: b.name }));
        const title = plan === 'buildings' ? 'Choose a building' : 'Choose a unit';
        return list(title, items, home, (item) => {
          const question = 'Add ' + item.label + ' to the end of the queue?';
          go({ ...here, edit: { question, ids: [...ids, item.id] } });
        });
      }
      // Two copies of the same unit can be queued. Identify a queued item by position, never by type.
      if (row === undefined) {
        const entries = q.queue.map((b, i) => ({ id: String(i), label: i + 1 + '. ' + b.name }));
        return list('Build queue · First is being built', entries, home, (p) => go({ ...here, row: Number(p.id) }));
      }
      const item = q.queue[row];
      const name = row + 1 + '. ' + item.name;
      const move = (by: number) => {
        const next = [...ids];
        next.splice(row + by, 0, ...next.splice(row, 1));
        const question = 'Move ' + name + ' to position ' + (row + by + 1) + '?';
        go({ ...here, edit: { question, ids: next } });
      };
      const remove = () => {
        const next = ids.filter((_, i) => i !== row);
        go({ ...here, edit: { question: 'Remove ' + name + ' from the queue?', ids: next } });
      };
      return panel(item.reason ? name + ' · ' + item.reason : name, [
        back({ plan, offset }),
        button('up', 'Move earlier', () => move(-1), row > 0),
        button('down', 'Move later', () => move(1), row + 1 < ids.length),
        button('remove', 'Remove from queue', remove),
      ]);
    }
    if (!unit) {
      return list(c.name + ' · Choose a worker', people, null, (p) => go({ unit: p, offset: 0 }));
    }
    const choose = { unit, offset: 0 };
    if (destination) {
      const confirm = () => {
        reset();
        draw();
        if (group === 'goods') moves.changeWork(unit.id, destination.id);
        else if (group) moves.work(unit.id, destination.id);
        else moves.putOutside(unit.id);
      };
      const goods = group === 'goods';
      const verb = goods ? 'Produce ' : 'Move ';
      const question = goods ? destination.label + ' · ' + unit.label : unit.label + ' → ' + destination.label;
      return panel(verb + question + '?', [
        back({ unit, group, offset }),
        button('confirm', goods ? 'Confirm production' : 'Confirm move', confirm),
      ]);
    }
    if (group === 'goods') {
      const prompt = unit.current ? 'Currently making ' + unit.current : 'Choose goods';
      return list(prompt, unit.goods, choose, (place) => go({ ...here, destination: place }));
    }
    if (group) {
      const places = group === 'tiles' ? tiles : buildings;
      return list(unit.label, places, choose, (place) => go({ ...here, destination: place }));
    }
    const actions = [
      back(start),
      button('tiles', 'Work a tile', () => go({ ...choose, group: 'tiles' }), tiles.length > 0),
      button('buildings', 'Work in a building', () => go({ ...choose, group: 'buildings' }), buildings.length > 0),
    ];
    if (unit.goods.length) {
      actions.push(button('goods', 'Change goods', () => go({ ...choose, group: 'goods' })));
    }
    if (!unit.outside) {
      const outside = { id: 'outside', label: 'Outside' };
      actions.push(button('outside', 'Move outside', () => go({ ...choose, destination: outside })));
    }
    return panel(unit.label + ' · Choose a destination', actions);
  };
  return { read, reset };
}
