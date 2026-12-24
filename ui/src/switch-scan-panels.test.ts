import { describe, expect, it } from 'vite-plus/test';
import { colonist, goods, jamestown } from './colony-fixture';
import type { EuropeButtons } from './europe-client';
import { europe } from './europe-fixture';
import type { ContextMenus, MenuData } from './popup-menu';
import { Scanner, type ScanNode } from './switch-scan';
import {
  colonyScanGroups,
  europeScanGroups,
  panelScanGroups,
  registerPanelScan,
  type ColonyScanMoves,
} from './switch-scan-panels';
import type { ColonyView } from './webgui';

type Call = [string, ...unknown[]];

/** A fake whose every method records its name and arguments, so a test can say what a pick dispatched. */
function fake<T extends object>(methods: readonly (keyof T)[]): { impl: T; calls: Call[] } {
  const calls: Call[] = [];
  const impl = Object.fromEntries(
    methods.map((m) => [m, (...args: unknown[]) => void calls.push([String(m), ...args])]),
  ) as T;
  return { impl, calls };
}

const colonyMoves = () =>
  fake<ColonyScanMoves>([
    'work',
    'putOutside',
    'changeWork',
    'equip',
    'board',
    'leaveShip',
    'load',
    'unload',
    'unloadAll',
    'fill',
    'transfer',
    'setQueue',
    'step',
  ]);

const europeButtons = () =>
  fake<EuropeButtons>(['recruit', 'train', 'board', 'leave', 'buy', 'sell', 'transfer', 'sail', 'redirect', 'unload']);

/** Jamestown with two ships in port and muskets in the warehouse, so cargo and equipping show. */
const port: ColonyView = {
  ...jamestown,
  warehouse: {
    ...jamestown.warehouse,
    goods: [
      { ...goods('lumber', 150), over: true },
      { ...goods('muskets', 40), over: false },
    ],
  },
  inPort: {
    title: 'In Port',
    selected: 'unit:10',
    cargo: 'Cargo on carrier',
    units: [
      {
        ...colonist('unit:10'),
        name: 'Caravel',
        cargo: {
          title: 'Cargo on Caravel',
          units: [colonist('unit:11')],
          goods: [goods('tools', 100), goods('food', 50)],
        },
      },
      { ...colonist('unit:12'), name: 'Frigate', cargo: { title: 'Cargo on Frigate', units: [], goods: [] } },
    ],
  },
};

/** Pick through groups by label, as the switch does, and run the leaf picked. */
function pick(groups: ScanNode[], ...labels: string[]): ScanNode {
  const scanner = new Scanner();
  scanner.setRoots(groups);
  let node: ScanNode | null = null;
  for (const label of labels) {
    for (let i = 0; i < 60 && !scanner.current()?.label.includes(label); i++) scanner.tick();
    expect(scanner.current()?.label, `looking for ${label}`).toContain(label);
    node = scanner.select();
  }
  if (!node) throw new Error('the last pick opened a group');
  node.action?.();
  return node;
}

const labels = (nodes: ScanNode[]): string[] => nodes.map((n) => n.label);

describe('colonyScanGroups', () => {
  it('offers each colonist with where they are, and only places they can go', () => {
    const groups = colonyScanGroups(port, colonyMoves().impl);
    expect(labels(groups)).toEqual(['Assign colonists', 'Cargo and ships in port', 'Build Queue', 'Other colonies']);
    const assign = groups[0].children!;
    expect(labels(assign)).toContain("Dutch Free Colonist, working in the Carpenter's house");
    expect(labels(assign)).toContain('Dutch Free Colonist, outside the colony');
    expect(labels(assign)).toContain('Dutch Free Colonist, aboard the Caravel');

    const carpenter = assign.find((n) => n.label.includes("Carpenter's house"))!;
    const places = labels(carpenter.children!);
    // Not the building they are in, not the empty schoolhouse plot, not the taken tile.
    expect(places.some((l) => l.includes("Work in the Carpenter's house"))).toBe(false);
    expect(places.some((l) => l.includes('Schoolhouse'))).toBe(false);
    expect(places).toContain('Work in the Town Hall, 0 of 3 workers, makes 1 Bells');
    expect(places).toContain('Stop work, outside the colony');
    expect(places).toContain('Board the Caravel');
    expect(places).toContain('Equip with warehouse goods');

    const tileWorker = assign.find((n) => n.label.includes('working the Plains tile'))!;
    expect(labels(tileWorker.children!)).toContain('Change what they make');
    const equip = carpenter.children!.find((n) => n.label === 'Equip with warehouse goods')!;
    // Muskets equip a colonist; lumber does not, so it is not offered.
    expect(labels(equip.children!)).toEqual(['Equip with Muskets, 40 in the warehouse']);
  });

  it('dispatches the same calls a drop makes', () => {
    const moves = colonyMoves();
    const groups = colonyScanGroups(port, moves.impl);
    pick(groups, 'Assign colonists', 'outside the colony', 'Work in the Town Hall');
    expect(moves.calls).toContainEqual(['work', 'unit:3', 'building:1']);
    pick(groups, 'Assign colonists', "Carpenter's house", 'Stop work');
    expect(moves.calls).toContainEqual(['putOutside', 'unit:2']);
    pick(groups, 'Assign colonists', 'working the Plains tile', 'Change what they make', 'Make 2 Cotton');
    expect(moves.calls).toContainEqual(['changeWork', 'unit:1', 'model.goods.cotton']);
    pick(groups, 'Assign colonists', 'aboard the Caravel', 'Go ashore');
    expect(moves.calls).toContainEqual(['leaveShip', 'unit:11']);
    pick(groups, 'Assign colonists', 'outside the colony', 'Board the Frigate');
    expect(moves.calls).toContainEqual(['board', 'unit:3', 'unit:12']);
    pick(groups, 'Assign colonists', 'outside the colony', 'Equip with warehouse goods', 'Equip with Muskets');
    expect(moves.calls).toContainEqual(['equip', 'unit:3', 'model.goods.muskets']);
  });

  it('loads, unloads and transfers cargo by list, asking the amount where picked', () => {
    const moves = colonyMoves();
    const groups = colonyScanGroups(port, moves.impl);
    pick(groups, 'Cargo and ships', 'Caravel', 'Load onto the Caravel', 'Muskets, 40', 'Choose the amount');
    expect(moves.calls).toContainEqual(['load', 'unit:10', 'model.goods.muskets', true]);
    pick(groups, 'Cargo and ships', 'Caravel', 'Load onto the Caravel', 'Lumber, 150', 'as much Lumber as fits');
    expect(moves.calls).toContainEqual(['load', 'unit:10', 'model.goods.lumber', false]);
    pick(groups, 'Cargo and ships', 'Caravel', 'Unload from the Caravel', '100 Tools', 'Unload this stack');
    expect(moves.calls).toContainEqual(['unload', 'unit:10', 'model.goods.tools', 100, false]);
    pick(groups, 'Cargo and ships', 'Caravel', 'Transfer to another ship', '50 Food', 'Transfer to the Frigate');
    expect(moves.calls).toContainEqual(['transfer', 'unit:10', 'unit:12', 'model.goods.food', 50]);
    pick(groups, 'Cargo and ships', 'Caravel', 'Unload everything');
    expect(moves.calls).toContainEqual(['unloadAll', 'unit:10']);
    pick(groups, 'Cargo and ships', 'Frigate', 'Top up the Frigate');
    expect(moves.calls).toContainEqual(['fill', 'unit:12']);
  });

  it('offers nothing for a colony that is not ours, and no cargo group with no ship in port', () => {
    expect(colonyScanGroups({ ...port, readOnly: true }, colonyMoves().impl)).toEqual([]);
    expect(colonyScanGroups(port, null)).toEqual([]);
    expect(labels(colonyScanGroups(jamestown, colonyMoves().impl))).toEqual([
      'Assign colonists',
      'Build Queue',
      'Other colonies',
    ]);
  });

  it('goes back a level at a time, with Back in every group', () => {
    const scanner = new Scanner();
    scanner.setRoots(colonyScanGroups(port, colonyMoves().impl));
    scanner.select(); // Assign colonists
    scanner.select(); // the first colonist
    expect(scanner.path()).toHaveLength(2);
    expect(labels(scanner.level())).toContain('Back');
    expect(scanner.back()).toBe(true);
    expect(scanner.path()).toEqual(['Assign colonists']);
  });
});

describe('europeScanGroups', () => {
  it('buys onto a chosen ship, sells stacks, and transfers between ships', () => {
    const buttons = europeButtons();
    const groups = europeScanGroups(europe, buttons.impl);
    expect(labels(groups)).toEqual(['Cargo', 'Units on the docks and aboard', 'Ships']);
    pick(groups, 'Cargo', 'Buy goods', 'Tools, buy at 4 gold', 'Onto the Frigate', 'choose the amount');
    expect(buttons.calls).toContainEqual(['buy', 'model.goods.tools', 'unit:2', true]);
    pick(groups, 'Cargo', 'Sell cargo', '100 Tools on the Caravel', 'Sell this stack');
    expect(buttons.calls).toContainEqual(['sell', 'model.goods.tools', 'unit:1', false, 100]);
    pick(groups, 'Cargo', 'Sell cargo', '50 Food on the Caravel', 'Sell all the Food');
    expect(buttons.calls).toContainEqual(['sell', 'model.goods.food', 'unit:1', false, 0]);
    pick(groups, 'Cargo', 'Transfer cargo', '100 Tools on the Caravel', 'Transfer to the Frigate');
    expect(buttons.calls).toContainEqual(['transfer', 'unit:1', 'unit:2', 'model.goods.tools', 100]);
  });

  it('boards and lands units, sails and unloads ships, and turns sailing ships around', () => {
    const buttons = europeButtons();
    const groups = europeScanGroups(europe, buttons.impl);
    pick(groups, 'Units on the docks', 'Expert Farmer boards the Frigate');
    expect(buttons.calls).toContainEqual(['board', 'unit:4', 'unit:2']);
    pick(groups, 'Units on the docks', 'Free Colonist leaves the Caravel');
    expect(buttons.calls).toContainEqual(['leave', 'unit:9']);
    pick(groups, 'Ships', 'Caravel, in port', 'Send the Caravel to sea');
    expect(buttons.calls).toContainEqual(['sail', 'unit:1']);
    pick(groups, 'Ships', 'Caravel, in port', 'Unload everything');
    expect(buttons.calls).toContainEqual(['unload', 'unit:1']);
    pick(groups, 'Ships', 'Turn the Merchantman around to Europe');
    expect(buttons.calls).toContainEqual(['redirect', 'unit:3', true]);
    pick(groups, 'Ships', 'Turn the Galleon around to America');
    expect(buttons.calls).toContainEqual(['redirect', 'unit:5', false]);
  });

  it('offers nothing to buy with no ship in port, and nothing at all when Europe is empty', () => {
    const noShip = { ...europe, inPort: [] };
    const cargo = europeScanGroups(noShip, europeButtons().impl).find((g) => g.label === 'Cargo');
    expect(cargo).toBeUndefined();
    const empty = { ...europe, inPort: [], docks: [], toAmerica: [], toEurope: [] };
    expect(europeScanGroups(empty, europeButtons().impl)).toEqual([]);
  });
});

describe('registerPanelScan', () => {
  it('hands groups to the shell and takes only its own away', () => {
    const first = registerPanelScan('colony', [{ id: 'a', label: 'A' }]);
    const second = registerPanelScan('colony', [{ id: 'b', label: 'B' }]);
    first();
    expect(labels(panelScanGroups('colony'))).toEqual(['B']);
    second();
    expect(panelScanGroups('colony')).toEqual([]);
  });

  it('builds registered groups only when scanning asks, and once', () => {
    let built = 0;
    const unregister = registerPanelScan('europe', () => {
      built++;
      return [{ id: 'a', label: 'A' }];
    });
    expect(built).toBe(0);
    expect(labels(panelScanGroups('europe'))).toEqual(['A']);
    expect(labels(panelScanGroups('europe'))).toEqual(['A']);
    expect(built).toBe(1);
    unregister();
  });
});

/** Engine menus as main.tsx gives them, recording what was asked for and what ran. */
function fakeMenus(): { menus: ContextMenus; calls: Call[] } {
  const calls: Call[] = [];
  const menu = (title: string, entries: MenuData['entries']): MenuData => ({ title, entries });
  const menus: ContextMenus = {
    unit: (id) => {
      calls.push(['unitMenu', id]);
      return menu('Unit', [
        { id: `fortify:${id}`, label: 'Fortify', enabled: true },
        { id: `rename:${id}`, label: 'Rename', enabled: false },
        { id: `debug:addGoods:${id}`, label: 'Add goods', enabled: true },
      ]);
    },
    colonyTile: (x, y) => {
      calls.push(['colonyTileMenu', x, y]);
      return menu('Tile', [{ id: `tileInfo:${x},${y}`, label: 'Tile info', enabled: true }]);
    },
    goods: (location, type, amount) => {
      calls.push(['goodsMenu', location, type, amount]);
      return menu('Goods', [{ id: `load:${location}:${type}`, label: 'Load onto Caravel', enabled: true }]);
    },
    colonyUnits: (colony) => {
      calls.push(['colonyUnitsMenu', colony]);
      return menu('Colony units', [{ id: 'unitMenu:unit:3', label: 'Free Colonist outside', enabled: true }]);
    },
    tile: (x, y) => menu('Tile', [{ id: `goTo:${x},${y}`, label: 'Go to here', enabled: true }]),
    show: () => {},
    run: (id) => void calls.push(['run', id]),
  };
  return { menus, calls };
}

describe('right-click menus by list', () => {
  it('offers colony unit, goods, tile and colony units menus, running entries by id', () => {
    const { menus, calls } = fakeMenus();
    const groups = colonyScanGroups(port, colonyMoves().impl, menus);
    expect(labels(groups)).toEqual([
      'Assign colonists',
      'Cargo and ships in port',
      'Build Queue',
      'Other colonies',
      'Unit menus',
      'Goods menus',
      'Tile menus',
      'Colony units menu',
    ]);
    // Menus are built by the Engine only when opened, not when the panel is.
    expect(calls).toEqual([]);
    pick(groups, 'Unit menus', 'Dutch Free Colonist, outside the colony', 'Fortify');
    expect(calls).toContainEqual(['unitMenu', 'unit:3']);
    expect(calls).toContainEqual(['run', 'fortify:unit:3']);
    // Disabled and debug entries are not offered.
    const unitMenus = groups.find((g) => g.label === 'Unit menus')!;
    expect(labels(unitMenus.children![0].open!())).toEqual(['Fortify']);
    // A goods entry offers choosing the amount, as a shift-click does.
    pick(groups, 'Goods menus', 'Muskets in the warehouse', 'Load onto Caravel', 'Choose the amount');
    expect(calls).toContainEqual(['goodsMenu', 'colony:1', 'model.goods.muskets', 40]);
    expect(calls).toContainEqual(['run', 'load:colony:1:model.goods.muskets,ask']);
    pick(groups, 'Goods menus', 'Tools aboard the Caravel', 'Load onto Caravel', 'Load onto Caravel');
    expect(calls).toContainEqual(['goodsMenu', 'unit:10', 'model.goods.tools', 100]);
    expect(calls).toContainEqual(['run', 'load:unit:10:model.goods.tools']);
    pick(groups, 'Tile menus', 'tile', 'Tile info');
    expect(calls.some(([name]) => name === 'colonyTileMenu')).toBe(true);
    // The C menu's unit entry opens that unit's menu as the next level.
    pick(groups, 'Colony units menu', 'Free Colonist outside', 'Fortify');
    expect(calls).toContainEqual(['colonyUnitsMenu', 'colony:1']);
    expect(calls).toContainEqual(['run', 'fortify:unit:3']);
  });

  it('offers Europe unit and goods menus for docks, ships, sailing ships and cargo', () => {
    const { menus, calls } = fakeMenus();
    const groups = europeScanGroups(europe, europeButtons().impl, menus);
    expect(labels(groups)).toEqual(['Cargo', 'Units on the docks and aboard', 'Ships', 'Unit menus', 'Goods menus']);
    const unitMenus = groups.find((g) => g.label === 'Unit menus')!;
    expect(labels(unitMenus.children!)).toContain('Expert Farmer, on the docks');
    expect(labels(unitMenus.children!)).toContain('Free Colonist, aboard the Caravel');
    expect(labels(unitMenus.children!)).toContain('Merchantman, sailing to America');
    expect(labels(unitMenus.children!)).toContain('Galleon, sailing to Europe');
    pick(groups, 'Unit menus', 'Merchantman, sailing to America', 'Fortify');
    expect(calls).toContainEqual(['run', 'fortify:unit:3']);
    pick(groups, 'Goods menus', 'Tools in the market', 'Load onto Caravel', 'Choose the amount');
    expect(calls).toContainEqual(['goodsMenu', 'europe', 'model.goods.tools', 100]);
    expect(calls).toContainEqual(['run', 'load:europe:model.goods.tools,ask']);
    pick(groups, 'Goods menus', 'Food aboard the Caravel', 'Load onto Caravel', 'Load onto Caravel');
    expect(calls).toContainEqual(['goodsMenu', 'unit:1', 'model.goods.food', 50]);
  });

  it('offers no menus without a way to run them', () => {
    const { menus } = fakeMenus();
    const noRun = { ...menus, run: undefined };
    expect(labels(colonyScanGroups(port, colonyMoves().impl, noRun))).not.toContain('Unit menus');
    expect(labels(europeScanGroups(europe, europeButtons().impl))).not.toContain('Unit menus');
  });
});

describe('colony stepping and the build queue by list', () => {
  it('steps to the previous and next colony, as the arrow keys do', () => {
    const moves = colonyMoves();
    const groups = colonyScanGroups(jamestown, moves.impl);
    pick(groups, 'Other colonies', 'Next colony from Jamestown');
    pick(groups, 'Other colonies', 'Previous colony from Jamestown');
    expect(moves.calls).toEqual([
      ['step', 'colony:1', 1],
      ['step', 'colony:1', -1],
    ]);
  });

  it('inserts at a chosen place, adds several at once, moves and removes, by setQueue', () => {
    const moves = colonyMoves();
    const groups = colonyScanGroups(jamestown, moves.impl, fakeMenus().menus);
    // The queue holds the Warehouse; Stockade and Wagon Train can be built,
    // the University cannot and is not offered for inserting.
    const queue = groups.find((g) => g.label === 'Build Queue')!;
    const insert = queue.children!.find((g) => g.label === 'Insert in the queue')!;
    expect(labels(insert.children!)).toEqual(['Stockade', 'Wagon Train']);
    pick(groups, 'Build Queue', 'Insert in the queue', 'Stockade', 'At the front, before Warehouse');
    expect(moves.calls).toContainEqual([
      'setQueue',
      'colony:1',
      ['model.building.stockade', 'model.building.warehouse'],
    ]);
    pick(
      groups,
      'Build Queue',
      'Insert several in the queue',
      'At the end, after Warehouse',
      'Add Stockade',
      'Add Wagon Train',
      'Insert Stockade, Wagon Train here',
    );
    expect(moves.calls).toContainEqual([
      'setQueue',
      'colony:1',
      ['model.building.warehouse', 'model.building.stockade', 'model.unit.wagonTrain'],
    ]);
    pick(groups, 'Build Queue', 'Add to the end of the queue', 'Wagon Train');
    expect(moves.calls).toContainEqual(['setQueue', 'colony:1', ['model.building.warehouse', 'model.unit.wagonTrain']]);
    pick(groups, 'Build Queue', 'Remove from the queue', 'Warehouse, place 1 of 1');
    expect(moves.calls).toContainEqual(['setQueue', 'colony:1', []]);
  });

  it('moves a queued item to a chosen place and opens Colopedia entries', () => {
    const moves = colonyMoves();
    const { menus, calls } = fakeMenus();
    const two = {
      ...jamestown,
      queue: {
        ...jamestown.queue,
        queue: [jamestown.queue.queue[0], { ...jamestown.queue.buildings[0] }],
      },
    };
    const groups = colonyScanGroups(two, moves.impl, menus);
    pick(groups, 'Build Queue', 'Move a queued item', 'Warehouse, place 1 of 2', 'At the end, after Stockade');
    expect(moves.calls).toContainEqual([
      'setQueue',
      'colony:1',
      ['model.building.stockade', 'model.building.warehouse'],
    ]);
    pick(groups, 'Build Queue', 'Colopedia', 'About University');
    expect(calls).toContainEqual(['run', 'colopedia:model.building.university']);
  });

  it('goes back out of a menu and out of adding several, undoing the last add', () => {
    const scanner = new Scanner();
    scanner.setRoots(colonyScanGroups(jamestown, colonyMoves().impl, fakeMenus().menus));
    const open = (label: string) => {
      for (let i = 0; i < 60 && !scanner.current()?.label.includes(label); i++) scanner.tick();
      expect(scanner.current()?.label).toContain(label);
      scanner.select();
    };
    open('Unit menus');
    open('outside the colony');
    expect(labels(scanner.level())).toContain('Back');
    expect(scanner.back()).toBe(true);
    expect(scanner.path()).toEqual(['Unit menus']);
    scanner.back();
    open('Build Queue');
    open('Insert several in the queue');
    open('At the front');
    open('Add Stockade');
    expect(labels(scanner.level())).toContain('Insert Stockade here');
    scanner.back();
    expect(labels(scanner.level())).not.toContain('Insert Stockade here');
  });
});
