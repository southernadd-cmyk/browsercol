import { orderOf, type Command } from './input';
import type { Tile } from './projection';
import type { SwitchAction } from './switch-panel';

const standing = ['skip', 'fortify', 'sentry', 'clearOrders', 'buildColony'] as const;
const work = ['road', 'plow', 'clearForest'] as const;
/** Orders that do no harm go at once: the next turn undoes them. */
const harmless: readonly string[] = ['skip', 'fortify', 'sentry'];
type Order = (typeof standing)[number] | (typeof work)[number];
const labels: Record<Order, string> = {
  skip: 'Skip this turn',
  fortify: 'Fortify',
  sentry: 'Stand guard',
  clearOrders: 'Clear orders',
  buildColony: 'Found colony',
  road: 'Build road',
  plow: 'Plough field',
  clearForest: 'Clear forest',
};

// Rank only actions already offered by the engine. Never infer a role from a translated unit name.
export function preferredOrder(orders: readonly string[], vacant: boolean, offensive: boolean) {
  if (orders.includes('assignRoute')) return null;
  if (work.some((k) => orders.includes(k))) return 'tile-work';
  if (offensive) {
    if (orders.includes('fortify')) return 'order-fortify';
    if (orders.includes('sentry')) return 'order-sentry';
  }
  if (vacant && orders.includes('buildColony')) return 'order-buildColony';
  return null;
}

export type OrdersPage = {
  kind: 'orders';
  unit: string;
  origin: Tile;
  group: 'unit' | 'work';
  pending?: Order;
};

export function orderPrompt(page: OrdersPage) {
  if (page.pending) return `${labels[page.pending]}? Choose Back to cancel.`;
  return page.group === 'unit' ? 'Choose a unit order.' : 'Choose work on this tile.';
}

// As in the Orders menu, Clear orders targets the active unit directly. All other
// commands must appear in the engine's latest list, including at confirmation.
export function orderActions(
  page: OrdersPage,
  available: () => readonly string[] | null,
  navigate: (next: OrdersPage | null) => void,
  issue: (command: Command) => void,
  vacant: () => boolean,
  offensive = false,
): SwitchAction[] {
  const allowed = (k: Order) => {
    const orders = available();
    if (!orders || (k === 'buildColony' && !vacant())) return false;
    if (k === 'clearOrders') return true;
    const name = orderOf({ k });
    return name !== null && orders.includes(name);
  };
  const back = (next: OrdersPage | null): SwitchAction => ({
    id: 'orders-back',
    label: 'Back',
    enabled: true,
    run: () => navigate(next),
  });
  const group: OrdersPage = { kind: 'orders', unit: page.unit, origin: page.origin, group: page.group };
  const pending = page.pending;
  if (pending) {
    return [
      back(group),
      {
        id: 'confirm-' + pending,
        label: 'Confirm: ' + labels[pending],
        enabled: allowed(pending),
        run: () => {
          if (allowed(pending)) issue({ k: pending });
        },
      },
    ];
  }
  const choices = (page.group === 'unit' ? standing : work).map((k) => ({
    id: 'order-' + k,
    label: labels[k],
    enabled: allowed(k),
    run: () => {
      if (!allowed(k)) return;
      if (harmless.includes(k)) issue({ k });
      else navigate({ ...group, pending: k });
    },
  }));
  if (page.group === 'work') return [...choices, back({ ...group, group: 'unit' })];
  const actions = [
    ...choices,
    {
      id: 'tile-work',
      label: 'Work on tile',
      enabled: work.some(allowed),
      run: () => navigate({ ...group, group: 'work' }),
    },
    back(null),
  ];
  const first = preferredOrder(available() ?? [], vacant(), offensive);
  const index = actions.findIndex((a) => a.enabled && a.id === first);
  if (index > 0) actions.unshift(...actions.splice(index, 1));
  return actions;
}
