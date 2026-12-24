// Single-switch scanning: one switch press picks the highlighted choice, and
// the highlight moves on by itself. This file is the part with no page in it:
// the menu the main map offers, the scanning state machine, and the controls
// of a dialog or screen read as choices. switch-scan-bar.tsx draws it and wires
// the switch key to it.
//
// Why a menu of commands, not synthetic keys or clicks on the map: the front
// end already names every order as a Command (input.ts) and the Engine
// already says which orders the active unit can take (side.orders in
// main.tsx), so scanning can offer only what would work and run it through
// the same path as a key press or an order button.
import { tabbables } from './focus';
import { orderOf, type Command, type Direction } from './input';

/** One choice the highlight can rest on. A group opens its children; the rest do something when picked. */
export interface ScanNode {
  /** Stable within its level, so a rebuilt menu can keep the player's place. */
  id: string;
  label: string;
  children?: ScanNode[];
  /**
   * Children worked out when the group is opened, for a menu the Engine
   * builds on asking (switch-scan-panels.ts) or a choice that builds on the
   * picks before it (adding several to the build queue). Worked out once,
   * then kept as the node's children.
   */
  open?: () => ScanNode[];
  command?: Command;
  /** A control of a dialog or screen, picked by activating it (activateControl). */
  control?: HTMLElement;
  /** A panel move picked from a list, as a drop would make it (switch-scan-panels.ts). */
  action?: () => void;
  /** A scanning setting: the interval changes by this many milliseconds, or scanning turns off. */
  setting?: 'faster' | 'slower' | 'off';
}

/** What the main map menu is built from: what main.tsx knows and the Engine has said. */
export interface ScanContext {
  /** The client Engine has loaded, so commands work. */
  ready: boolean;
  /** A unit is active, so it can move and take orders. */
  active: boolean;
  /** The orders the active unit can take now, by the Engine's names. */
  orders: readonly string[];
  /** The player has a Europe to open (independence takes it away). */
  hasEurope: boolean;
}

const DIRECTIONS: [Direction, string][] = [
  ['N', 'North'],
  ['NE', 'North-east'],
  ['E', 'East'],
  ['SE', 'South-east'],
  ['S', 'South'],
  ['SW', 'South-west'],
  ['W', 'West'],
  ['NW', 'North-west'],
];

/**
 * The orders offered, in the Orders menu's order (menus.ts), each only while
 * the Engine lists it for the active unit. Rename is left out on purpose: it
 * asks for typed text, which one switch cannot give yet.
 */
const ORDER_ITEMS: [string, Command][] = [
  ['Build colony', { k: 'buildColony' }],
  ['Fortify', { k: 'fortify' }],
  ['Sentry', { k: 'sentry' }],
  ['Skip this turn', { k: 'skip' }],
  ['Plow', { k: 'plow' }],
  ['Clear forest', { k: 'clearForest' }],
  ['Build road', { k: 'road' }],
  ['Load', { k: 'load' }],
  ['Unload', { k: 'unload' }],
  // Go To asks where to with a list of destinations (a choice dialog), so it
  // needs no tile picking; picking a free tile on the map stays pointer work.
  ['Go to', { k: 'selectDestination' }],
  ['Assign trade route', { k: 'assignRoute' }],
  ['Disband unit', { k: 'disband' }],
];

/** The scanning settings group, offered on the main map and on screens alike. */
export const settingsGroup = (): ScanNode => ({
  id: 'settings',
  label: 'Scan settings',
  children: [
    { id: 'faster', label: 'Scan faster', setting: 'faster' },
    { id: 'slower', label: 'Scan slower', setting: 'slower' },
    { id: 'off', label: 'Turn switch scanning off', setting: 'off' },
  ],
});

/**
 * The main map's choices: Move and Orders for the active unit, the Screens
 * that open over the map, End turn, and the scan settings. With no active
 * unit (the AI is moving, or every unit has orders) Move and Orders go, so
 * the highlight never rests on a group with nothing in it.
 */
export function mainMenu(ctx: ScanContext): ScanNode[] {
  if (!ctx.ready) return [];
  const groups: ScanNode[] = [];
  if (ctx.active) {
    groups.push({
      id: 'move',
      label: 'Move',
      children: DIRECTIONS.map(([direction, label]) => ({
        id: `move-${direction}`,
        label,
        command: { k: 'move', direction } as Command,
      })),
    });
    const orders = ORDER_ITEMS.filter(([, c]) => ctx.orders.includes(orderOf(c) ?? '')).map(([label, command]) => ({
      id: `order-${command.k}`,
      label,
      command,
    }));
    // These need an active unit but no order from the Engine: Wait passes to
    // the next unit, Clear orders and Next unit on tile act on this one.
    orders.push(
      { id: 'order-wait', label: 'Wait for another unit', command: { k: 'nextUnit' } as Command },
      { id: 'order-clear', label: 'Clear orders', command: { k: 'clearOrders' } as Command },
      { id: 'order-change', label: 'Next unit on tile', command: { k: 'change' } as Command },
    );
    groups.push({ id: 'orders', label: 'Orders', children: orders });
  }
  const screens: ScanNode[] = [];
  if (ctx.hasEurope) screens.push({ id: 'screen-europe', label: 'Europe', command: { k: 'showEurope' } });
  screens.push(
    { id: 'screen-find', label: 'Find settlement', command: { k: 'findSettlement' } },
    { id: 'screen-report', label: 'Turn report', command: { k: 'showTurnReport' } },
    { id: 'screen-routes', label: 'Trade routes', command: { k: 'tradeRoutes' } },
  );
  groups.push({ id: 'screens', label: 'Screens', children: screens });
  groups.push({ id: 'end-turn', label: 'End turn', command: { k: 'endTurn' } });
  groups.push(settingsGroup());
  return groups;
}

/** The Back choice every group ends with, so a wrong group is never a trap. */
export const BACK: ScanNode = { id: 'back', label: 'Back' };

/** A menu as a string, to tell a rebuilt menu from the one already scanning. */
export function menuSignature(nodes: readonly ScanNode[]): string {
  return nodes.map((n) => (n.children ? `${n.id}(${menuSignature(n.children)})` : n.id)).join(' ');
}

/**
 * The scanning state: a stack of opened groups and where the highlight rests
 * in the level on show. The page feeds it fresh roots whenever the game or
 * the open dialog changes; the player's place is kept by group id where the
 * group still exists, and lost back to the top level where it does not.
 */
/** A node's children, working them out first if it opens lazily; null for a leaf. */
function childrenOf(node: ScanNode): ScanNode[] | null {
  if (!node.children && node.open) node.children = node.open();
  return node.children ?? null;
}

export class Scanner {
  private roots: ScanNode[] = [];
  private signature = '';
  private stack: string[] = [];
  private at = 0;

  /** The choices on show now: a group's children and Back, or the top level. */
  level(): ScanNode[] {
    let nodes = this.roots;
    for (const id of this.stack) {
      const group = nodes.find((n) => n.id === id && (n.children || n.open));
      if (!group) return this.roots;
      nodes = childrenOf(group)!;
    }
    return this.stack.length ? [...nodes, BACK] : nodes;
  }

  /** The group labels the player has opened, outermost first. */
  path(): string[] {
    const labels: string[] = [];
    let nodes = this.roots;
    for (const id of this.stack) {
      const group = nodes.find((n) => n.id === id && (n.children || n.open));
      if (!group) break;
      labels.push(group.label);
      nodes = childrenOf(group)!;
    }
    return labels;
  }

  /** The highlighted choice, or null when there is nothing to pick. */
  current(): ScanNode | null {
    const level = this.level();
    return level.length ? level[Math.min(this.at, level.length - 1)] : null;
  }

  /** Hand the scanner a rebuilt menu. The same menu again changes nothing. */
  setRoots(roots: ScanNode[]) {
    const signature = menuSignature(roots);
    if (signature === this.signature) {
      this.roots = roots;
      return;
    }
    const highlighted = this.current()?.id;
    this.signature = signature;
    this.roots = roots;
    // Keep the opened groups that still exist, in order; drop the rest.
    const kept: string[] = [];
    let nodes = roots;
    for (const id of this.stack) {
      const group = nodes.find((n) => n.id === id && (n.children || n.open));
      if (!group) break;
      kept.push(id);
      nodes = childrenOf(group)!;
    }
    if (kept.length !== this.stack.length) this.at = 0;
    this.stack = kept;
    // The highlight follows the choice it was on, not its place: a menu that
    // gains entries (the active unit arriving after the AI's turn) must not
    // move the highlight onto a different choice under the player's press.
    const followed = this.level().findIndex((n) => n.id === highlighted);
    this.at = followed >= 0 ? followed : Math.min(this.at, Math.max(0, this.level().length - 1));
  }

  /** Move the highlight to the next choice, round at the end. */
  tick() {
    const level = this.level();
    if (level.length) this.at = (this.at + 1) % level.length;
  }

  /**
   * Pick the highlighted choice. A group opens and Back closes one, and both
   * answer null; anything else answers the node for the page to act on, with
   * the scanner back at the top level for whatever comes next.
   */
  select(): ScanNode | null {
    const node = this.current();
    if (!node) return null;
    if (node.id === BACK.id && this.stack.length) {
      this.stack.pop();
      this.at = 0;
      return null;
    }
    // A group with nothing in it (a menu the Engine had nothing for) does
    // not open: there would be only Back to pick, and the player stays put.
    const children = childrenOf(node);
    if (children) {
      if (children.length) {
        this.stack.push(node.id);
        this.at = 0;
      }
      return null;
    }
    this.stack = [];
    this.at = 0;
    return node;
  }

  /** Back one group without picking, for the Escape key. Whether there was a group to leave. */
  back(): boolean {
    if (!this.stack.length) return false;
    this.stack.pop();
    this.at = 0;
    return true;
  }

  /** Whether a group is open. */
  get grouped(): boolean {
    return this.stack.length > 0;
  }
}

/** What a control is called, for the highlight and the live announcement. */
export function controlLabel(el: HTMLElement): string {
  const named =
    el.getAttribute('aria-label')?.trim() ||
    el.textContent?.replace(/\s+/g, ' ').trim() ||
    el.getAttribute('title')?.trim() ||
    '';
  if (named) return named;
  if (el instanceof HTMLInputElement) {
    // A radio or check box wrapped in its label (the start screen's nations):
    // the label's text is its name, where its value is an engine id.
    const label = el.labels?.[0];
    const labelled = (label?.innerText ?? label?.textContent)?.replace(/\s+/g, ' ').trim();
    return labelled || el.placeholder || el.value || el.type;
  }
  if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.textContent?.trim() || 'Choice';
  return el.tagName.toLowerCase();
}

/**
 * A dialog's or screen's controls as choices, in the order Tab reaches them
 * (focus.ts), with the dialog's default button (data-enter, panels.tsx)
 * first: it is the choice Enter would take, so it is the one a quick switch
 * press should get. The scanning overlay's own controls are never offered.
 */
export function controlNodes(root: ParentNode): ScanNode[] {
  // A number field's step buttons are out of the Tab order (controls.tsx),
  // but they are how a switch player sets the number without typing, so they
  // scan in their place beside the field.
  const steppers = [...root.querySelectorAll<HTMLElement>('.ui-number-step:not([disabled])')];
  // A list box's rows (find settlement, trade routes, saved games) keep only
  // the selected row in the Tab order; every row is a choice here.
  const rows = [...root.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]:not([aria-disabled="true"])')];
  const controls = [...new Set([...tabbables(root), ...steppers, ...rows])]
    .filter((el) => !el.closest('[data-switch-scan]'))
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const enter = controls.findIndex((el) => el.hasAttribute('data-enter'));
  const ordered = enter > 0 ? [controls[enter], ...controls.filter((_, i) => i !== enter)] : controls;
  return ordered.map((el, i) => ({
    // The label is part of the id, so a dialog whose buttons change under the
    // highlight is a new menu and the highlight starts again at the default.
    id: `control-${i}-${controlLabel(el)}`,
    label: controlLabel(el),
    control: el,
  }));
}

/**
 * An open drop-down list's options as choices (controls.tsx Select): they are
 * not tabbable, being one list to the keyboard, but each is a choice here.
 */
export function optionNodes(root: ParentNode): ScanNode[] {
  return [...root.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])')].map((el, i) => ({
    id: `option-${i}-${controlLabel(el)}`,
    label: controlLabel(el),
    control: el,
  }));
}

/** Whether picking this control means typing into it, so scanning must pause and leave the keys to it. */
export function isTextControl(el: HTMLElement): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  if (el.isContentEditable) return true;
  if (!(el instanceof HTMLInputElement)) return false;
  return !['button', 'checkbox', 'radio', 'submit', 'reset', 'file', 'range', 'color'].includes(el.type);
}

/**
 * Pick a control. Buttons, links, checkboxes and radios are clicked, as a
 * pointer would. A select steps to its next option and says so with the
 * events a change by hand fires, since opening its list needs a second kind
 * of press one switch has not got. A text field is only focused: the caller
 * pauses scanning until Escape, so typing keeps its keys.
 */
export function activateControl(el: HTMLElement): 'done' | 'typing' {
  if (isTextControl(el)) {
    el.focus();
    return 'typing';
  }
  if (el instanceof HTMLSelectElement) {
    if (el.options.length) {
      el.selectedIndex = (el.selectedIndex + 1) % el.options.length;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return 'done';
  }
  el.focus();
  el.click();
  // A list box row is opened by a double click (or Enter on the list), where
  // one click only selects it: picking the row means opening it.
  if (el.getAttribute('role') === 'option' && el.closest('[role="listbox"]')) {
    el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  }
  return 'done';
}

/** The scan interval's bounds and step, in milliseconds. */
export const INTERVAL = { min: 400, max: 4000, step: 200, start: 1200 } as const;

export const clampInterval = (ms: number): number =>
  Math.min(INTERVAL.max, Math.max(INTERVAL.min, Math.round(ms) || INTERVAL.start));

/** Whether switch scanning is on, and how fast it scans. Kept in localStorage by switch-scan-bar.tsx. */
export interface SwitchSettings {
  on: boolean;
  intervalMs: number;
}

/**
 * The settings a page load starts with: ?switch=1 or ?switch=0 and
 * ?switchInterval=MS in the address win over what was kept, so a link can
 * turn scanning on for a player who cannot reach a settings screen to do it.
 */
export function switchSettings(search: string, kept: string | null): SwitchSettings {
  let settings: SwitchSettings = { on: false, intervalMs: INTERVAL.start };
  try {
    const parsed = kept ? (JSON.parse(kept) as Partial<SwitchSettings>) : null;
    if (parsed) settings = { on: parsed.on === true, intervalMs: clampInterval(Number(parsed.intervalMs)) };
  } catch {
    // A kept value that will not parse is no setting at all.
  }
  const params = new URLSearchParams(search);
  if (params.has('switch')) settings.on = params.get('switch') !== '0';
  if (params.has('switchInterval')) settings.intervalMs = clampInterval(Number(params.get('switchInterval')));
  return settings;
}

/** Whether a key press is the switch: Space or Enter alone, held keys counting once. */
export function isSwitchKey(e: {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  repeat: boolean;
}): boolean {
  return (e.key === ' ' || e.key === 'Enter') && !e.ctrlKey && !e.altKey && !e.metaKey && !e.repeat;
}
