// Switch scanning lists for the colony and Europe panels: what dragging does
// there, as groups a switch player can pick through. Picking a colonist and
// then a job calls the same ColonyMoves the drop calls (colony-panel.tsx),
// and picking goods and then a ship calls the same EuropeButtons the drop
// calls (panels.tsx, europe-client.ts); nothing here invents a move the
// panels do not already make. The panels hand their groups to the registry
// below while they are open, and switch-scan-bar.tsx puts them in front of
// the panel's own buttons, so the buttons keep scanning as they did.
import type { EuropeButtons } from './europe-client';
import type { ContextMenus, MenuData } from './popup-menu';
import type { ScanNode } from './switch-scan';
import type { ColonyView, GoodsAmount, GuiEvents, UnitRef } from './webgui';

/** The colony moves the lists call: the drag's own, from ColonyMoves (colony-panel.tsx). */
export interface ColonyScanMoves {
  work(unit: string, location: string): void;
  putOutside(unit: string): void;
  changeWork(unit: string, goods: string): void;
  equip(unit: string, goods: string): void;
  board(unit: string, ship: string): void;
  leaveShip(unit: string): void;
  load(ship: string, goods: string, ask: boolean): void;
  unload(ship: string, goods: string, stack: number, ask: boolean): void;
  unloadAll(ship: string): void;
  fill(ship: string): void;
  transfer(from: string, to: string, goods: string, stack: number): void;
  /** Set the build queue to these types in order, as a drop in the queue panel does. */
  setQueue(colony: string, types: string[]): void;
  /** Open the previous (-1) or next (1) colony's panel, as the arrow keys do. */
  step(colony: string, by: -1 | 1): void;
}

type Europe = GuiEvents['europe'];

const leaf = (id: string, label: string, action: () => void): ScanNode => ({ id, label, action });
const group = (id: string, label: string, children: ScanNode[]): ScanNode[] =>
  children.length ? [{ id, label, children }] : [];
const makes = (goods: readonly GoodsAmount[]): string =>
  goods.length ? `, makes ${goods.map((g) => `${g.amount} ${g.name}`).join(', ')}` : '';

/** Where a colonist is now, and the place a destination list leaves out because they are already there. */
interface Colonist {
  unit: UnitRef;
  /** "working in the Carpenter's house", for the label. */
  where: string;
  /** The building, tile or ship id they are at, 'outside', for leaving that destination out. */
  at: string;
  aboard: boolean;
}

function colonistsOf(c: ColonyView): Colonist[] {
  const found: Colonist[] = [];
  for (const b of c.buildings)
    for (const unit of b.workers)
      found.push({ unit, where: `working in the ${b.name}`, at: b.id ?? '', aboard: false });
  for (const t of c.tiles)
    for (const unit of t.workers)
      found.push({ unit, where: `working the ${t.name} tile${makes(t.production)}`, at: t.id, aboard: false });
  for (const unit of c.outside.units) found.push({ unit, where: 'outside the colony', at: 'outside', aboard: false });
  for (const ship of c.inPort.units)
    for (const unit of ship.cargo.units)
      found.push({ unit, where: `aboard the ${ship.name}`, at: ship.id, aboard: true });
  return found;
}

/** The warehouse goods a colonist can be equipped with, as a drop on the colonist equips them. */
const EQUIPS = ['model.goods.muskets', 'model.goods.horses', 'model.goods.tools'];

/** Where one colonist can go: a building, a tile, outside, a ship, other work, or equipment. */
function destinations(c: ColonyView, moves: ColonyScanMoves, who: Colonist): ScanNode[] {
  const { unit } = who;
  const out: ScanNode[] = [];
  for (const b of c.buildings) {
    if (b.site || b.id === null || b.capacity === 0 || b.id === who.at) continue;
    const full = b.workers.length >= b.capacity ? ', full' : '';
    const output = b.production ? `, makes ${b.production.amount} ${b.production.name}` : '';
    out.push(
      leaf(`work-${b.id}`, `Work in the ${b.name}, ${b.workers.length} of ${b.capacity} workers${full}${output}`, () =>
        moves.work(unit.id, b.id!),
      ),
    );
  }
  for (const t of c.tiles) {
    // The centre tile takes no colonist, and a taken tile is not the colony's to work.
    if (t.centre || t.taken || !t.ours || t.id === who.at) continue;
    const number = t.pos[0] * 3 + t.pos[1] + 1;
    const worker = t.workers[0] && t.workers[0].id !== unit.id ? `, worked by ${t.workers[0].name}` : '';
    out.push(
      leaf(`work-${t.id}`, `Work the ${t.name} tile ${number}${makes(t.production)}${worker}`, () =>
        moves.work(unit.id, t.id),
      ),
    );
  }
  // What else a working colonist could make where they are, as their menu offers.
  const choices = (unit.choices ?? []).filter((g) => g.type !== unit.work);
  out.push(
    ...group(
      'change-work',
      'Change what they make',
      choices.map((g) => leaf(`make-${g.type}`, `Make ${g.amount} ${g.name}`, () => moves.changeWork(unit.id, g.type))),
    ),
  );
  if (who.at !== 'outside')
    out.push(
      who.aboard
        ? leaf('ashore', 'Go ashore outside the colony', () => moves.leaveShip(unit.id))
        : leaf('outside', 'Stop work, outside the colony', () => moves.putOutside(unit.id)),
    );
  for (const ship of c.inPort.units) {
    if (ship.id === who.at) continue;
    out.push(leaf(`board-${ship.id}`, `Board the ${ship.name}`, () => moves.board(unit.id, ship.id)));
  }
  const equips = c.warehouse.goods.filter((g) => g.amount > 0 && EQUIPS.includes(g.type));
  out.push(
    ...group(
      'equip',
      'Equip with warehouse goods',
      equips.map((g) =>
        leaf(`equip-${g.type}`, `Equip with ${g.name}, ${g.amount} in the warehouse`, () =>
          moves.equip(unit.id, g.type),
        ),
      ),
    ),
  );
  return out;
}

/** One ship in a colony port: load, unload, transfer, and the U and L keys as choices. */
function colonyShip(c: ColonyView, moves: ColonyScanMoves, ship: ColonyView['inPort']['units'][number]): ScanNode {
  const others = c.inPort.units.filter((s) => s.id !== ship.id);
  const children: ScanNode[] = [
    ...group(
      'load',
      `Load onto the ${ship.name}`,
      c.warehouse.goods
        .filter((g) => g.amount > 0)
        .map((g) => ({
          id: `load-${g.type}`,
          label: `${g.name}, ${g.amount} in the warehouse`,
          children: [
            leaf('all', `Load as much ${g.name} as fits`, () => moves.load(ship.id, g.type, false)),
            leaf('ask', 'Choose the amount', () => moves.load(ship.id, g.type, true)),
          ],
        })),
    ),
    ...group('unload', `Unload from the ${ship.name}`, [
      ...ship.cargo.goods.map((g, i) => ({
        id: `unload-${i}-${g.type}`,
        label: `${g.amount} ${g.name}`,
        children: [
          leaf('stack', `Unload this stack of ${g.amount} ${g.name}`, () =>
            moves.unload(ship.id, g.type, g.amount, false),
          ),
          leaf('ask', 'Choose the amount', () => moves.unload(ship.id, g.type, g.amount, true)),
        ],
      })),
      ...ship.cargo.units.map((u) => leaf(`ashore-${u.id}`, `Put ${u.name} ashore`, () => moves.leaveShip(u.id))),
    ]),
    ...group(
      'transfer',
      'Transfer to another ship',
      others.length
        ? ship.cargo.goods.map((g, i) => ({
            id: `transfer-${i}-${g.type}`,
            label: `${g.amount} ${g.name}`,
            children: others.map((to) =>
              leaf(`to-${to.id}`, `Transfer to the ${to.name}`, () => moves.transfer(ship.id, to.id, g.type, g.amount)),
            ),
          }))
        : [],
    ),
  ];
  if (ship.cargo.goods.length || ship.cargo.units.length)
    children.push(leaf('unload-all', `Unload everything from the ${ship.name}`, () => moves.unloadAll(ship.id)));
  if (c.warehouse.goods.some((g) => g.amount > 0))
    children.push(leaf('fill', `Top up the ${ship.name} from the warehouse`, () => moves.fill(ship.id)));
  return { id: `ship-${ship.id}`, label: ship.name, children };
}

/**
 * The colony panel's scanning groups: assign each colonist, work the ships
 * in port, edit the build queue, step to another colony, and the
 * right-click menus.
 */
export function colonyScanGroups(c: ColonyView, moves: ColonyScanMoves | null, menus?: ContextMenus): ScanNode[] {
  if (!moves || c.readOnly) return [];
  return [
    ...group(
      'assign',
      'Assign colonists',
      colonistsOf(c).map((who) => ({
        id: `colonist-${who.unit.id}`,
        label: `${who.unit.name}, ${who.where}`,
        children: destinations(c, moves, who),
      })),
    ),
    ...group(
      'cargo',
      'Cargo and ships in port',
      c.inPort.units.map((ship) => colonyShip(c, moves, ship)),
    ),
    ...buildQueue(c, moves, menus),
    // Stepping is all the panel can call: it is sent this colony alone, with
    // no list of the player's colonies to pick from by name.
    {
      id: 'other-colonies',
      label: 'Other colonies',
      children: [
        leaf('previous', `Previous colony from ${c.name}`, () => moves.step(c.id, -1)),
        leaf('next', `Next colony from ${c.name}`, () => moves.step(c.id, 1)),
      ],
    },
    ...colonyMenus(c, menus),
  ];
}

/** Buy, sell and transfer in Europe, by goods and ship, as the market and cargo drops do. */
function europeCargo(e: Europe, buttons: EuropeButtons): ScanNode[] {
  const ships = e.inPort;
  const buy = ships.length
    ? e.market.map((g) => {
        const label = `${g.name}, buy at ${g.buy} gold, sell at ${g.sell} gold${g.enabled ? '' : ', boycotted'}`;
        const onto = (ship: Europe['inPort'][number]): ScanNode[] => [
          leaf('ask', `Buy ${g.name} for the ${ship.name}, choose the amount`, () => buttons.buy(g.id, ship.id, true)),
          leaf('all', `Buy as much ${g.name} as fits on the ${ship.name}`, () => buttons.buy(g.id, ship.id, false)),
        ];
        return ships.length === 1
          ? { id: `buy-${g.id}`, label, children: onto(ships[0]) }
          : {
              id: `buy-${g.id}`,
              label,
              children: ships.map((ship) => ({
                id: `onto-${ship.id}`,
                label: `Onto the ${ship.name}`,
                children: onto(ship),
              })),
            };
      })
    : [];
  const sell = ships.flatMap((ship) =>
    (ship.cargo ?? [])
      .filter((item) => item.kind === 'goods')
      .map((item, i) => {
        const price = e.market.find((g) => g.id === item.id)?.sell;
        const worth = price === undefined ? '' : `, sells at ${price} gold each`;
        return {
          id: `sell-${ship.id}-${i}-${item.id}`,
          label: `${item.amount} ${item.name} on the ${ship.name}${worth}${item.boycotted ? ', boycotted' : ''}`,
          children: [
            leaf('ask', `Sell ${item.name}, choose the amount`, () =>
              buttons.sell(item.id, ship.id, true, item.amount),
            ),
            leaf('stack', `Sell this stack of ${item.amount} ${item.name}`, () =>
              buttons.sell(item.id, ship.id, false, item.amount),
            ),
            leaf('all', `Sell all the ${item.name} on the ${ship.name}`, () =>
              buttons.sell(item.id, ship.id, false, 0),
            ),
          ],
        };
      }),
  );
  const transfer = ships.flatMap((ship) =>
    (ship.cargo ?? [])
      .filter((item) => item.kind === 'goods')
      .map((item, i) => ({
        id: `transfer-${ship.id}-${i}-${item.id}`,
        label: `${item.amount} ${item.name} on the ${ship.name}`,
        children: ships
          .filter((to) => to.id !== ship.id)
          .map((to) =>
            leaf(`to-${to.id}`, `Transfer to the ${to.name}`, () =>
              buttons.transfer(ship.id, to.id, item.id, item.amount),
            ),
          ),
      }))
      .filter((node) => node.children.length),
  );
  return [
    ...group('buy', 'Buy goods', buy),
    ...group('sell', 'Sell cargo', sell),
    ...group('transfer', 'Transfer cargo between ships', transfer),
  ];
}

/**
 * The Europe panel's scanning groups. Recruit, train and purchase need no
 * list: their buttons and cards scan with the panel's controls. What drag
 * alone did, turning a sailing ship around and moving cargo between ships,
 * is here, with named buy, sell, board and leave choices beside the
 * panel's picture buttons.
 */
export function europeScanGroups(e: Europe, buttons: EuropeButtons, menus?: ContextMenus): ScanNode[] {
  const units: ScanNode[] = [
    ...e.docks.flatMap((u) =>
      e.inPort.map((ship) =>
        leaf(`board-${u.id}-${ship.id}`, `${u.name} boards the ${ship.name}`, () => buttons.board(u.id, ship.id)),
      ),
    ),
    ...e.inPort.flatMap((ship) =>
      (ship.cargo ?? [])
        .filter((item) => item.kind === 'unit')
        .map((item) =>
          leaf(`leave-${item.id}`, `${item.name} leaves the ${ship.name} for the docks`, () => buttons.leave(item.id)),
        ),
    ),
  ];
  const ships: ScanNode[] = [
    ...e.inPort.map((ship) => ({
      id: `ship-${ship.id}`,
      label: `${ship.name}, in port`,
      children: [
        leaf('sail', `Send the ${ship.name} to sea`, () => buttons.sail(ship.id)),
        ...(ship.cargo?.length
          ? [leaf('unload', `Unload everything from the ${ship.name}`, () => buttons.unload(ship.id))]
          : []),
      ],
    })),
    ...e.toAmerica.map((ship) =>
      leaf(
        `redirect-${ship.id}`,
        `Turn the ${ship.name} around to Europe${ship.turnsLabel ? `, ${ship.turnsLabel}` : ''}`,
        () => buttons.redirect(ship.id, true),
      ),
    ),
    ...e.toEurope.map((ship) =>
      leaf(
        `redirect-${ship.id}`,
        `Turn the ${ship.name} around to America${ship.turnsLabel ? `, ${ship.turnsLabel}` : ''}`,
        () => buttons.redirect(ship.id, false),
      ),
    ),
  ];
  return [
    ...group('cargo', 'Cargo', europeCargo(e, buttons)),
    ...group('units', 'Units on the docks and aboard', units),
    ...group('ships', 'Ships', ships),
    ...europeMenus(e, menus),
  ];
}

/**
 * The Engine's right-click menus as scanning choices. The entries are the
 * Engine's own (Menus.java, through popup-menu.tsx), picked by running the
 * entry id exactly as the open menu does; nothing is duplicated here.
 * Disabled entries are left out, as the highlight resting on a choice that
 * does nothing helps nobody, and debug entries are left out because one of
 * them asks for typed text. A goods entry that a shift-click would ask an
 * amount for offers that as a second choice, and an entry that opens a
 * unit's menu opens it as the next level instead of as a pop-up.
 */
const ASKS = /^(load|unload|buy|sell):/;

export function menuNodes(menu: MenuData | null, menus: ContextMenus): ScanNode[] {
  if (!menu || !menus.run) return [];
  const run = (id: string) => menus.run!(id);
  return menu.entries
    .filter((e) => e.enabled && !e.id.startsWith('debug:'))
    .map((e, i): ScanNode => {
      const id = `entry-${i}-${e.id}`;
      if (e.id.startsWith('unitMenu:'))
        return { id, label: e.label, open: () => menuNodes(menus.unit(e.id.slice('unitMenu:'.length)), menus) };
      if (ASKS.test(e.id))
        return {
          id,
          label: e.label,
          children: [leaf('run', e.label, () => run(e.id)), leaf('ask', 'Choose the amount', () => run(`${e.id},ask`))],
        };
      return leaf(id, e.label, () => run(e.id));
    });
}

/** One Engine menu as a scanning group, built by the Engine only when opened. */
export const menuGroup = (id: string, label: string, get: () => MenuData | null, menus: ContextMenus): ScanNode => ({
  id,
  label,
  open: () => menuNodes(get(), menus),
});

/** The right-click menus of a colony: its units, its goods, its empty tiles, and the C menu. */
function colonyMenus(c: ColonyView, menus: ContextMenus | undefined): ScanNode[] {
  if (!menus?.run) return [];
  const units: ScanNode[] = [
    ...colonistsOf(c).map((who) =>
      menuGroup(`unit-${who.unit.id}`, `${who.unit.name}, ${who.where}`, () => menus.unit(who.unit.id), menus),
    ),
    ...c.inPort.units.map((ship) =>
      menuGroup(`unit-${ship.id}`, `${ship.name}, in port`, () => menus.unit(ship.id), menus),
    ),
  ];
  const goods: ScanNode[] = [
    ...c.warehouse.goods
      .filter((g) => g.amount > 0)
      .map((g) =>
        menuGroup(
          `goods-warehouse-${g.type}`,
          `${g.amount} ${g.name} in the warehouse`,
          () => menus.goods(c.id, g.type, g.amount),
          menus,
        ),
      ),
    ...c.inPort.units.flatMap((ship) =>
      ship.cargo.goods.map((g, i) =>
        menuGroup(
          `goods-${ship.id}-${i}-${g.type}`,
          `${g.amount} ${g.name} aboard the ${ship.name}`,
          () => menus.goods(ship.id, g.type, g.amount),
          menus,
        ),
      ),
    ),
  ];
  // A tile with a worker opens the worker's menu, which Unit menus already
  // offers; the tile's own menu is for the tiles nobody works.
  const tiles = c.tiles
    .filter((t) => t.workers.length === 0)
    .map((t) =>
      menuGroup(
        `tile-${t.id}`,
        `${t.name} tile ${t.pos[0] * 3 + t.pos[1] + 1}${t.centre ? ', the colony centre' : ''}`,
        () => menus.colonyTile(t.at[0], t.at[1]),
        menus,
      ),
    );
  return [
    ...group('unit-menus', 'Unit menus', units),
    ...group('goods-menus', 'Goods menus', goods),
    ...group('tile-menus', 'Tile menus', tiles),
    ...(menus.colonyUnits
      ? [menuGroup('colony-units', 'Colony units menu', () => menus.colonyUnits!(c.id), menus)]
      : []),
  ];
}

/** The right-click menus of Europe: every unit shown, the market's goods, and cargo goods. */
function europeMenus(e: Europe, menus: ContextMenus | undefined): ScanNode[] {
  if (!menus?.run) return [];
  const seen = new Set<string>();
  const units: ScanNode[] = [];
  const addUnit = (id: string, label: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    units.push(menuGroup(`unit-${id}`, label, () => menus.unit(id), menus));
  };
  for (const u of e.docks) addUnit(u.id, `${u.name}, on the docks`);
  for (const ship of e.inPort) {
    addUnit(ship.id, `${ship.name}, in port`);
    for (const item of ship.cargo ?? [])
      if (item.kind === 'unit') addUnit(item.id, `${item.name}, aboard the ${ship.name}`);
  }
  for (const ship of e.toAmerica) addUnit(ship.id, `${ship.name}, sailing to America`);
  for (const ship of e.toEurope) addUnit(ship.id, `${ship.name}, sailing to Europe`);
  const goods: ScanNode[] = [
    ...e.market.map((g) =>
      menuGroup(`goods-market-${g.id}`, `${g.name} in the market`, () => menus.goods('europe', g.id, 100), menus),
    ),
    ...e.inPort.flatMap((ship) =>
      (ship.cargo ?? [])
        .filter((item) => item.kind === 'goods')
        .map((item, i) =>
          menuGroup(
            `goods-${ship.id}-${i}-${item.id}`,
            `${item.amount} ${item.name} aboard the ${ship.name}`,
            () => menus.goods(ship.id, item.id, item.amount),
            menus,
          ),
        ),
    ),
  ];
  return [...group('unit-menus', 'Unit menus', units), ...group('goods-menus', 'Goods menus', goods)];
}

/**
 * The build queue by list. setQueue takes the whole queue in order, as a
 * drop in the queue panel sends it, so inserting at a chosen place and
 * inserting several at once are the same call the drag makes. Adding
 * several is a chain of picks, each adding one to the handful, ending in
 * the insert itself; Back takes the last one out of the handful again.
 * What cannot be built yet is not offered, as it cannot be dragged either;
 * its Colopedia entry is, as the right-click there gives it.
 */
function buildQueue(c: ColonyView, moves: ColonyScanMoves, menus: ContextMenus | undefined): ScanNode[] {
  const q = c.queue;
  const ids = q.queue.map((b) => b.type);
  const buildable = [...q.buildings, ...q.units].filter((b) => b.reason === null);
  if (!buildable.length && !ids.length) return [];
  const atLabel = (at: number): string =>
    at === 0
      ? ids.length
        ? `At the front, before ${q.queue[0].name}`
        : 'At the front of the empty queue'
      : at === ids.length
        ? `At the end, after ${q.queue[ids.length - 1].name}`
        : `After ${q.queue[at - 1].name}, before ${q.queue[at].name}`;
  const positions = (make: (at: number) => ScanNode): ScanNode[] =>
    Array.from({ length: ids.length + 1 }, (_, at) => make(at));
  const insert = (types: string[], at: number) =>
    moves.setQueue(c.id, [...ids.slice(0, at), ...types, ...ids.slice(at)]);
  const chain = (at: number, chosen: typeof buildable): ScanNode[] => [
    ...(chosen.length
      ? [
          leaf(`done-${chosen.length}`, `Insert ${chosen.map((b) => b.name).join(', ')} here`, () =>
            insert(
              chosen.map((b) => b.type),
              at,
            ),
          ),
        ]
      : []),
    ...buildable.map((b) => ({
      id: `add-${b.type}`,
      label: `Add ${b.name}`,
      open: () => chain(at, [...chosen, b]),
    })),
  ];
  const about = menus?.run
    ? [...new Map([...q.queue, ...q.buildings, ...q.units].map((b) => [b.type, b])).values()].map((b) =>
        leaf(`about-${b.type}`, `About ${b.name}`, () => menus.run!(`colopedia:${b.type}`)),
      )
    : [];
  return group('build-queue', q.title, [
    ...group(
      'insert',
      'Insert in the queue',
      buildable.map((b) => ({
        id: `insert-${b.type}`,
        label: b.name,
        children: positions((at) => leaf(`at-${at}`, atLabel(at), () => insert([b.type], at))),
      })),
    ),
    ...group(
      'insert-several',
      'Insert several in the queue',
      buildable.length ? positions((at) => ({ id: `at-${at}`, label: atLabel(at), open: () => chain(at, []) })) : [],
    ),
    ...group(
      'add-end',
      'Add to the end of the queue',
      buildable.map((b) => leaf(`add-${b.type}`, b.name, () => insert([b.type], ids.length))),
    ),
    ...group(
      'move-queued',
      'Move a queued item',
      q.queue
        .map((b, i) => ({
          id: `queued-${i}-${b.type}`,
          label: `${b.name}, place ${i + 1} of ${ids.length}`,
          children: Array.from({ length: ids.length + 1 }, (_, at) => at)
            .filter((at) => at !== i && at !== i + 1)
            .map((at) =>
              leaf(`at-${at}`, atLabel(at), () => {
                const next = [...ids];
                next.splice(at > i ? at - 1 : at, 0, ...next.splice(i, 1));
                moves.setQueue(c.id, next);
              }),
            ),
        }))
        .filter((n) => n.children.length),
    ),
    ...group(
      'remove-queued',
      'Remove from the queue',
      q.queue.map((b, i) =>
        leaf(`remove-${i}-${b.type}`, `${b.name}, place ${i + 1} of ${ids.length}`, () =>
          moves.setQueue(
            c.id,
            ids.filter((_, j) => j !== i),
          ),
        ),
      ),
    ),
    ...group('colopedia', 'Colopedia', about),
  ]);
}

/**
 * The groups the open colony or Europe panel offers, kept here by the panel
 * itself (panels.tsx) for switch-scan-bar.tsx to read. One panel of a kind
 * is open at a time; the token tells a panel's own registration from the
 * next one's, so closing the old one cannot take the new one's groups away.
 */
const registered = new Map<string, { token: object; groups?: ScanNode[]; build?: () => ScanNode[] }>();

/**
 * Register a panel's groups, or a way to build them: a builder runs only
 * when scanning first asks, so a player who never turns scanning on pays
 * nothing for the lists, and its result is kept for that registration.
 */
export function registerPanelScan(kind: string, groups: ScanNode[] | (() => ScanNode[])): () => void {
  const token = {};
  registered.set(kind, typeof groups === 'function' ? { token, build: groups } : { token, groups });
  return () => {
    if (registered.get(kind)?.token === token) registered.delete(kind);
  };
}

export function panelScanGroups(kind: string): ScanNode[] {
  const entry = registered.get(kind);
  if (!entry) return [];
  entry.groups ??= entry.build?.() ?? [];
  return entry.groups;
}
