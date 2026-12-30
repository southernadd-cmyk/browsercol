// The first switch page of a turn (BC05b, BC06b): what the active unit most likely does next, a step or two away, and
// everything else behind Menu.
import type { SwitchAction } from './switch-panel';

export interface TurnFacts {
  ourTurn: boolean;
  /** There is an active unit; and it is on the map. */
  unit: boolean;
  placed: boolean;
  canMove: boolean;
  canSkip: boolean;
  preferOrders?: boolean;
  /** The last move again, as the move page words it; null when this unit has none to repeat. */
  again: string | null;
}

export interface TurnRuns {
  again: () => void;
  move: () => void;
  skip: () => void;
  goTo: () => void;
  orders: () => void;
  end: () => void;
  menu: () => void;
}

export function turnActions(f: TurnFacts, run: TurnRuns): SwitchAction[] {
  const action = (id: string, label: string, enabled: boolean, go: () => void) => ({ id, label, enabled, run: go });
  const goTo = action('go-to', 'Go to', f.ourTurn && f.placed, run.goTo);
  const orders = action('unit-orders', 'More orders', f.ourTurn && f.placed, run.orders);
  return [
    ...(f.again === null ? [] : [action('keep-going', `Keep going: ${f.again}`, f.ourTurn && f.canMove, run.again)]),
    action('move-unit', 'Move', f.ourTurn && f.canMove, run.move),
    action('skip', 'Skip this unit', f.ourTurn && f.canSkip, run.skip),
    ...(f.preferOrders ? [orders, goTo] : [goTo, orders]),
    // With units still to move the game says how many, and asks.
    action('end', 'End turn', f.ourTurn, run.end),
    action('menu', 'Menu', f.ourTurn, run.menu),
  ];
}

export interface MenuFacts {
  unit: boolean;
  europe: boolean;
  carrier?: boolean;
  /** Somewhere a unit was last sent, which the active one can go to as well. */
  lastPlace: boolean;
}

export interface MenuRuns {
  back: () => void;
  next: () => void;
  centre: () => void;
  lastPlace: () => void;
  map: () => void;
  europe: () => void;
  help: () => void;
  game: () => void;
}

export function menuActions(f: MenuFacts, run: MenuRuns): SwitchAction[] {
  const action = (id: string, label: string, enabled: boolean, go: () => void) => ({ id, label, enabled, run: go });
  const next = action('next', 'Next unit', f.unit, run.next);
  const map = action('map', 'Explore map', true, run.map);
  const europe = action('europe', 'Europe and trade', f.europe, run.europe);
  return [
    action('menu-back', 'Back', true, run.back),
    ...(f.carrier && f.europe ? [europe, next, map] : [next, map, europe]),
    ...(f.lastPlace ? [action('last-place', 'Go to the last place', true, run.lastPlace)] : []),
    action('centre', 'Centre on unit', f.unit, run.centre),
    action('game', 'Game menu', true, run.game),
    action('help', 'Help', true, run.help),
  ];
}
