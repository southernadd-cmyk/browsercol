import type { ColonyMoves } from './colony-panel';
import type { Dialog } from './dialogs';
import type { SwitchAction, SwitchContext } from './switch-panel';
import type { ColonyView } from './webgui';

type Colony = Extract<Dialog, { kind: 'colony' }>;
type Place = { id: string; label: string };
type Worker = Place & { outside: boolean };
type Page = {
  unit?: Worker;
  group?: 'tiles' | 'buildings';
  offset: number;
  destination?: Place;
};

function roster(c: ColonyView) {
  const people: Worker[] = [];
  const tiles: Place[] = [];
  const buildings: Place[] = [];
  const add = (workers: ColonyView['outside']['units'], where: string, outside = false) => {
    for (const [i, u] of workers.entries()) {
      const n = workers.length > 1 ? ' ' + (i + 1) : '';
      people.push({ id: u.id, label: u.name + n + ' · ' + where, outside });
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
  moves: Pick<ColonyMoves, 'work' | 'putOutside'>,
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
      return { ...root, actions: [...root.actions, open] };
    }
    const { unit, group, destination, offset } = here;
    const panel = (prompt: string, actions: SwitchAction[]): SwitchContext => ({
      key: JSON.stringify(['workers', dialog.id, c.id, here, prompt]),
      blocked: false,
      prompt,
      actions,
    });
    const back = (next: Page | null) => button('back', 'Back', () => go(next));
    // Bound the number of stops even in a large colony. Keep a way out on every page.
    const list = <T extends Place>(prompt: string, entries: T[], parent: Page | null, select: (p: T) => void) => {
      const end = Math.min(offset + 4, entries.length);
      const actions = entries.slice(offset, end).map((p) => button('pick-' + p.id, p.label, () => select(p)));
      if (entries.length > 4) {
        actions.push(button('more', 'More', () => go({ ...here, offset: end === entries.length ? 0 : end })));
      }
      return panel(prompt, [back(parent), ...actions]);
    };
    if (!unit) {
      return list(c.name + ' · Choose a worker', people, null, (p) => go({ unit: p, offset: 0 }));
    }
    const choose = { unit, offset: 0 };
    if (destination) {
      const confirm = () => {
        reset();
        draw();
        if (group) moves.work(unit.id, destination.id);
        else moves.putOutside(unit.id);
      };
      return panel('Move ' + unit.label + ' → ' + destination.label + '?', [
        back({ unit, group, offset }),
        button('confirm', 'Confirm move', confirm),
      ]);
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
    if (!unit.outside) {
      const outside = { id: 'outside', label: 'Outside' };
      actions.push(button('outside', 'Move outside', () => go({ ...choose, destination: outside })));
    }
    return panel(unit.label + ' · Choose a destination', actions);
  };
  return { read, reset };
}
