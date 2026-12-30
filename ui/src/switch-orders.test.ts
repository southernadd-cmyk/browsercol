import { describe, expect, it } from 'vite-plus/test';
import type { Command } from './input';
import { orderActions, type OrdersPage } from './switch-orders';
import { createScanner, scan } from './switchScanner';

const unit: OrdersPage = { kind: 'orders', unit: 'unit:1', origin: [3, 2], group: 'unit' };

function setup(orders: string[], vacant = () => true, offensive = false) {
  let page: OrdersPage | null = unit;
  let available: string[] | null = orders;
  const issued: Command[] = [];
  const actions = () => {
    const current = page;
    if (!current) throw new Error('orders closed');
    return orderActions(
      current,
      () => (page === current ? available : null),
      (next) => (page = next),
      (command) => issued.push(command),
      vacant,
      offensive,
    );
  };
  return {
    action: (id: string) => actions().find((a) => a.id === id)!,
    enabled: () =>
      actions()
        .filter((a) => a.enabled)
        .map((a) => a.id),
    change: (next: string[] | null) => {
      available = next;
    },
    page: () => page,
    issued,
  };
}

describe('switch unit orders', () => {
  it('puts tile work or founding first without issuing a command or trusting engine list order', () => {
    const orders = ['skip', 'fortify', 'sentry', 'buildColony'];
    const settler = setup(orders);
    expect(settler.enabled()[0]).toBe('order-buildColony');
    settler.action('order-buildColony').run();
    expect(settler.enabled()).toEqual(['orders-back', 'confirm-buildColony']);
    expect(settler.issued).toEqual([]);
    const pioneer = setup([...orders, 'plow']);
    expect(pioneer.enabled()[0]).toBe('tile-work');
    expect(setup(['plow', ...orders]).enabled()).toEqual(pioneer.enabled());
    expect(setup(orders, () => false).enabled()[0]).toBe('order-skip');
  });

  it('favours available defensive orders for combat units and leaves carriers alone', () => {
    const orders = ['skip', 'fortify', 'sentry', 'buildColony'];
    const soldier = setup(orders, () => true, true);
    expect(soldier.enabled()[0]).toBe('order-fortify');
    soldier.change(['skip', 'sentry']);
    expect(soldier.enabled()[0]).toBe('order-sentry');
    const ship = setup(['skip', 'sentry', 'assignRoute'], () => true, true);
    expect(ship.enabled()[0]).toBe('order-skip');
  });

  it('requires a vacant site and a live founding order at confirmation', () => {
    let empty = true;
    const menu = setup(['buildColony'], () => empty);
    menu.action('order-buildColony').run();
    const confirm = menu.action('confirm-buildColony');
    expect(menu.enabled()).toEqual(['orders-back', 'confirm-buildColony']);
    empty = false;
    confirm.run();
    expect(menu.enabled()).toEqual(['orders-back']);
    empty = true;
    menu.change([]);
    confirm.run();
    expect(menu.issued).toEqual([]);
    menu.change(['buildColony']);
    menu.action('confirm-buildColony').run();
    expect(menu.issued).toEqual([{ k: 'buildColony' }]);
  });

  it('uses engine availability and never offers disband or cargo shortcuts', () => {
    const menu = setup(['fortify', 'skip', 'disband', 'load', 'unload']);
    expect(menu.enabled()).toEqual(['order-skip', 'order-fortify', 'order-clearOrders', 'orders-back']);
    menu.action('order-sentry').run();
    expect(menu.page()).toBe(unit);
    expect(menu.issued).toEqual([]);
  });

  it('starts confirmation with Back and returns to the same work group without issuing an order', () => {
    const menu = setup(['road']);
    menu.action('tile-work').run();
    expect(menu.enabled()).toEqual(['order-road', 'orders-back']);
    menu.action('order-road').run();
    expect(menu.enabled()).toEqual(['orders-back', 'confirm-road']);
    menu.action('orders-back').run();
    expect(menu.page()).toEqual({ ...unit, group: 'work' });
    menu.action('orders-back').run();
    expect(menu.page()).toEqual(unit);
    menu.action('orders-back').run();
    expect(menu.page()).toBeNull();
    expect(menu.issued).toEqual([]);
  });

  it('issues only the reviewed command and ignores a callback from the previous page', () => {
    const menu = setup(['road', 'plow', 'clearForest']);
    menu.action('tile-work').run();
    menu.action('order-road').run();
    const old = menu.action('confirm-road');
    menu.action('orders-back').run();
    menu.action('order-clearForest').run();
    old.run();
    expect(menu.issued).toEqual([]);
    menu.action('confirm-clearForest').run();
    expect(menu.issued).toEqual([{ k: 'clearForest' }]);
  });

  it('rechecks availability when a highlighted order is selected and when confirmed', () => {
    const menu = setup(['road']);
    menu.action('tile-work').run();
    const page = menu.page();
    const choice = menu.action('order-road');
    menu.change([]);
    choice.run();
    expect(menu.page()).toBe(page);
    menu.change(['road']);
    menu.action('order-road').run();
    const confirm = menu.action('confirm-road');
    menu.change(['skip']);
    expect(menu.enabled()).toEqual(['orders-back']);
    confirm.run();
    expect(menu.issued).toEqual([]);
  });

  it('runs a harmless order at once, and founding only after confirmation, in either scan mode', () => {
    for (const mode of ['auto', 'manual'] as const) {
      const menu = setup(['skip', 'fortify', 'buildColony']);
      const choose = (id: string) => {
        const ids = menu.enabled();
        let state = createScanner(mode, ids.length);
        expect(scan(state, { type: 'enter' }).selected).toBeNull();
        for (let i = 0; i < ids.length; i++) {
          state = scan(state, { type: mode === 'auto' ? 'tick' : 'space' }).state;
          if (ids[state.index] === id) {
            const { selected } = scan(state, { type: 'enter' });
            expect(selected).toBe(i);
            menu.action(id).run();
            return;
          }
        }
        throw new Error('Order not reachable: ' + id);
      };
      choose('order-fortify');
      expect(menu.issued).toEqual([{ k: 'fortify' }]);
      choose('order-buildColony');
      expect(menu.issued).toHaveLength(1);
      choose('confirm-buildColony');
      expect(menu.issued).toEqual([{ k: 'fortify' }, { k: 'buildColony' }]);
    }
  });

  it('allows clear orders only while the original unit is still active', () => {
    const menu = setup([]);
    menu.action('order-clearOrders').run();
    const confirm = menu.action('confirm-clearOrders');
    menu.change(null);
    confirm.run();
    expect(menu.issued).toEqual([]);
    expect(menu.enabled()).toEqual(['orders-back']);
    const fresh = setup([]);
    fresh.action('order-clearOrders').run();
    fresh.action('confirm-clearOrders').run();
    expect(fresh.issued).toEqual([{ k: 'clearOrders' }]);
  });
});
