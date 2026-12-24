// @vitest-environment jsdom
import { describe, expect, it } from 'vite-plus/test';
import {
  activateControl,
  controlNodes,
  isSwitchKey,
  mainMenu,
  optionNodes,
  Scanner,
  switchSettings,
  type ScanContext,
} from './switch-scan';

const ctx = (over: Partial<ScanContext> = {}): ScanContext => ({
  ready: true,
  active: true,
  orders: ['buildColony', 'fortify', 'goto'],
  hasEurope: true,
  ...over,
});
const labels = (nodes: { label: string }[]) => nodes.map((n) => n.label);
const group = (nodes: ReturnType<typeof mainMenu>, id: string) => nodes.find((n) => n.id === id);

describe('mainMenu', () => {
  it('offers Move, Orders, Screens, End turn and the scan settings', () => {
    expect(labels(mainMenu(ctx()))).toEqual(['Move', 'Orders', 'Screens', 'End turn', 'Scan settings']);
    expect(labels(group(mainMenu(ctx()), 'move')!.children!)).toEqual([
      'North',
      'North-east',
      'East',
      'South-east',
      'South',
      'South-west',
      'West',
      'North-west',
    ]);
    expect(labels(group(mainMenu(ctx()), 'screens')!.children!)).toEqual([
      'Europe',
      'Find settlement',
      'Turn report',
      'Trade routes',
    ]);
  });

  it('offers only the orders the Engine lists for the active unit, plus Wait, Clear orders and Next unit on tile', () => {
    expect(labels(group(mainMenu(ctx()), 'orders')!.children!)).toEqual([
      'Build colony',
      'Fortify',
      'Go to',
      'Wait for another unit',
      'Clear orders',
      'Next unit on tile',
    ]);
    // Sentry, Skip, Disband and the rest are not the Engine's to give this unit.
    expect(labels(group(mainMenu(ctx({ orders: [] })), 'orders')!.children!)).toEqual([
      'Wait for another unit',
      'Clear orders',
      'Next unit on tile',
    ]);
  });

  it('drops Move and Orders with no active unit, Europe once it is gone, and everything before the game', () => {
    expect(labels(mainMenu(ctx({ active: false })))).toEqual(['Screens', 'End turn', 'Scan settings']);
    expect(labels(group(mainMenu(ctx({ hasEurope: false })), 'screens')!.children!)).not.toContain('Europe');
    expect(mainMenu(ctx({ ready: false }))).toEqual([]);
  });

  it('runs End turn and the moves as the commands the keys run', () => {
    const menu = mainMenu(ctx());
    expect(group(menu, 'end-turn')!.command).toEqual({ k: 'endTurn' });
    expect(group(menu, 'move')!.children![2].command).toEqual({ k: 'move', direction: 'E' });
  });
});

describe('Scanner', () => {
  const scanner = () => {
    const s = new Scanner();
    s.setRoots(mainMenu(ctx()));
    return s;
  };

  it('starts on the first choice and goes round at the end', () => {
    const s = scanner();
    expect(s.current()?.label).toBe('Move');
    for (let i = 0; i < 5; i++) s.tick();
    expect(s.current()?.label).toBe('Move');
  });

  it('opens a group, ends it with Back, and Back returns to the top level', () => {
    const s = scanner();
    expect(s.select()).toBeNull();
    expect(s.path()).toEqual(['Move']);
    expect(labels(s.level()).at(-1)).toBe('Back');
    for (let i = 0; i < 8; i++) s.tick();
    expect(s.current()?.label).toBe('Back');
    expect(s.select()).toBeNull();
    expect(s.path()).toEqual([]);
    expect(s.current()?.label).toBe('Move');
  });

  it('answers a picked command and starts again at the top level', () => {
    const s = scanner();
    s.tick(); // Orders
    s.select();
    expect(s.current()?.label).toBe('Build colony');
    expect(s.select()?.command).toEqual({ k: 'buildColony' });
    expect(s.path()).toEqual([]);
    expect(s.current()?.label).toBe('Move');
  });

  it('keeps an open group across a rebuilt menu that still has it, and drops one that does not', () => {
    const s = scanner();
    s.tick();
    s.select(); // Orders, on Build colony
    s.tick(); // Fortify
    s.setRoots(mainMenu(ctx({ orders: ['buildColony', 'fortify', 'sentry'] })));
    expect(s.path()).toEqual(['Orders']);
    s.setRoots(mainMenu(ctx({ active: false })));
    expect(s.path()).toEqual([]);
    expect(s.current()?.label).toBe('Screens');
  });

  it('keeps the highlight on its choice when a rebuilt menu gains entries before it', () => {
    const s = new Scanner();
    s.setRoots(mainMenu(ctx({ active: false }))); // Screens, End turn, Scan settings
    expect(s.current()?.label).toBe('Screens');
    s.setRoots(mainMenu(ctx())); // the active unit arrives: Move and Orders go first
    expect(s.current()?.label).toBe('Screens');
  });

  it('backs out with back(), and only while a group is open', () => {
    const s = scanner();
    expect(s.back()).toBe(false);
    s.select();
    expect(s.back()).toBe(true);
    expect(s.current()?.label).toBe('Move');
  });
});

describe('controlNodes', () => {
  const root = (html: string) => {
    const box = document.createElement('div');
    box.innerHTML = html;
    document.body.append(box);
    return box;
  };

  it("puts the dialog's default button first and leaves disabled controls out", () => {
    const box = root(
      '<button>Cancel</button><button disabled>Never</button><button data-enter>OK</button><button>Help</button>',
    );
    expect(labels(controlNodes(box))).toEqual(['OK', 'Cancel', 'Help']);
    box.remove();
  });

  it("offers a number field's step buttons beside the field, though Tab skips them", () => {
    const box = root(
      '<input aria-label="Amount"><button class="ui-number-step" tabindex="-1" aria-label="Increase">▲</button>' +
        '<button class="ui-number-step" tabindex="-1" aria-label="Decrease">▼</button><button>OK</button>',
    );
    expect(labels(controlNodes(box))).toEqual(['Amount', 'Increase', 'Decrease', 'OK']);
    box.remove();
  });

  it('names controls by their label, their text, or what they hold', () => {
    const box = root(
      '<button aria-label="Close"></button><input placeholder="Colony name"><select><option>Classic</option></select>',
    );
    expect(labels(controlNodes(box))).toEqual(['Close', 'Colony name', 'Classic']);
    box.remove();
  });

  it('names a radio or check box by its wrapping label, not its engine value', () => {
    const box = root(
      '<label><input type="radio" value="model.nation.dutch">Dutch Trade</label>' +
        '<label><input type="checkbox" value="on">Music</label>',
    );
    expect(labels(controlNodes(box))).toEqual(['Dutch Trade', 'Music']);
    box.remove();
  });

  it('offers every row of a list box, though only the selected row is in the Tab order', () => {
    const box = root(
      '<div role="listbox"><button role="option" tabindex="0">Fort Nassau</button>' +
        '<button role="option" tabindex="-1">Fort Orange</button></div><button>OK</button>',
    );
    expect(labels(controlNodes(box))).toEqual(['Fort Nassau', 'Fort Orange', 'OK']);
    box.remove();
  });

  it('opens a list box row with a double click, where one click only selects it', () => {
    const box = root('<div role="listbox"><button role="option" tabindex="-1">Fort Orange</button></div>');
    const row = box.querySelector<HTMLElement>('[role="option"]')!;
    const seen: string[] = [];
    row.addEventListener('click', () => seen.push('click'));
    row.addEventListener('dblclick', () => seen.push('dblclick'));
    activateControl(row);
    expect(seen).toEqual(['click', 'dblclick']);
    box.remove();
  });
});

describe('optionNodes', () => {
  it("offers an open drop-down list's options, leaving disabled ones out", () => {
    const box = document.createElement('div');
    box.innerHTML =
      '<div role="option">Classic</div><div role="option" aria-disabled="true">Locked</div><div role="option">FreeCol</div>';
    expect(labels(optionNodes(box))).toEqual(['Classic', 'FreeCol']);
  });
});

describe('activateControl', () => {
  it('clicks a button and a checkbox', () => {
    const box = document.createElement('div');
    box.innerHTML = '<button>Go</button><input type="checkbox">';
    document.body.append(box);
    const [button, box_] = [...box.querySelectorAll('button, input')] as HTMLElement[];
    let clicks = 0;
    button.addEventListener('click', () => clicks++);
    expect(activateControl(button)).toBe('done');
    expect(clicks).toBe(1);
    expect(activateControl(box_)).toBe('done');
    expect((box_ as HTMLInputElement).checked).toBe(true);
    box.remove();
  });

  it('steps a select to its next option, round at the end, and fires change', () => {
    const select = document.createElement('select');
    select.innerHTML = '<option value="a">A</option><option value="b">B</option>';
    document.body.append(select);
    let changes = 0;
    select.addEventListener('change', () => changes++);
    expect(activateControl(select)).toBe('done');
    expect(select.value).toBe('b');
    activateControl(select);
    expect(select.value).toBe('a');
    expect(changes).toBe(2);
    select.remove();
  });

  it('only focuses a text field, so typing keeps its keys', () => {
    const input = document.createElement('input');
    document.body.append(input);
    expect(activateControl(input)).toBe('typing');
    expect(document.activeElement).toBe(input);
    input.remove();
  });
});

describe('switchSettings', () => {
  it('is off at the starting interval with nothing asked and nothing kept', () => {
    expect(switchSettings('', null)).toEqual({ on: false, intervalMs: 1200 });
  });

  it('takes the kept choice, and the address over it', () => {
    const kept = JSON.stringify({ on: true, intervalMs: 2000 });
    expect(switchSettings('', kept)).toEqual({ on: true, intervalMs: 2000 });
    expect(switchSettings('?switch=0', kept)).toEqual({ on: false, intervalMs: 2000 });
    expect(switchSettings('?switch=1&switchInterval=800', null)).toEqual({ on: true, intervalMs: 800 });
  });

  it('holds the interval within its bounds and shrugs off a kept value that will not parse', () => {
    expect(switchSettings('?switchInterval=50', null).intervalMs).toBe(400);
    expect(switchSettings('?switchInterval=99999', null).intervalMs).toBe(4000);
    expect(switchSettings('', 'not json')).toEqual({ on: false, intervalMs: 1200 });
  });
});

describe('isSwitchKey', () => {
  const key = (k: string, mods: Partial<Parameters<typeof isSwitchKey>[0]> = {}) => ({
    key: k,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    repeat: false,
    ...mods,
  });

  it('is Space or Enter alone, once per press', () => {
    expect(isSwitchKey(key(' '))).toBe(true);
    expect(isSwitchKey(key('Enter'))).toBe(true);
    expect(isSwitchKey(key('Enter', { altKey: true }))).toBe(false);
    expect(isSwitchKey(key(' ', { repeat: true }))).toBe(false);
    expect(isSwitchKey(key('Tab'))).toBe(false);
  });
});
