// Switch scanning over the page (switch-scan.ts has the menu and the state
// machine): a bar along the bottom shows the choices and the one highlighted,
// the highlight moves on by itself, and one switch press (Space or Enter)
// picks it. It is off unless the player asks for it, with ?switch=1 in the
// address, Ctrl+Alt+S, or a choice kept from last time, so no other player's
// keys change: while it is on, Space and Enter are the switch and no longer
// skip a unit or end the turn, which is why the press is taken in the capture
// phase, before the game's own key handlers (main.tsx) and a dialog's Enter.
//
// What is scanned follows what is on show: a pop-up menu, else the top
// dialog, else the title or start screen, else the main map's menu of
// commands. A dialog's controls are its tabbable elements with its default
// button first. The colony and Europe panels put their list groups in front
// of their buttons (switch-scan-panels.ts): assigning colonists and moving
// cargo by picking from lists, where a pointer would drag.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { inTextField } from './accelerators';
import type { Command } from './input';
import {
  activateControl,
  clampInterval,
  controlNodes,
  INTERVAL,
  isSwitchKey,
  mainMenu,
  optionNodes,
  Scanner,
  settingsGroup,
  switchSettings,
  type ScanContext,
  type ScanNode,
  type SwitchSettings,
} from './switch-scan';
import { panelScanGroups } from './switch-scan-panels';
import './switch-scan.css';

/** Where the on/off choice and the interval are kept between visits. */
const KEY = 'browsercol.switchScan';

/** What installSwitchScan needs from the page (main.tsx). */
export interface SwitchScanDeps {
  /** The game as it stands now, for the main map menu. */
  context: () => ScanContext;
  /** Run a command, the same path a key press or an order button takes. */
  run: (c: Command) => void;
  /** The active unit's tile menu as a group (the Shift+T pop-up), or null for none. */
  tileMenu?: () => ScanNode | null;
}

/** The bar: where the player is, the highlighted choice, and the level it sits in. */
export function SwitchScanBar({
  path,
  items,
  at,
  intervalMs,
  paused,
}: {
  path: string[];
  items: ScanNode[];
  at: number;
  intervalMs: number;
  paused: boolean;
}) {
  const current = items[at];
  return (
    <div id="switch-scan" data-switch-scan="">
      <div data-scan-path="">{path.length ? path.join(' › ') : 'Switch scanning'}</div>
      {/* The live region is the highlighted choice itself, so a screen reader
          says each one as the highlight reaches it. */}
      <div data-scan-current="" role="status" aria-live="polite">
        {paused ? 'Typing. Press Escape to return to scanning.' : (current?.label ?? 'Waiting')}
      </div>
      <ul data-scan-items="">
        {items.map((item, i) => (
          <li key={item.id} data-scan-at={i === at ? '' : undefined}>
            {item.label}
          </li>
        ))}
      </ul>
      <p data-scan-hint="">
        Space or Enter picks the highlighted choice. Scanning every {(intervalMs / 1000).toFixed(1)} seconds; [ and ]
        change the speed, Escape goes back.
      </p>
    </div>
  );
}

/** Whether an element is on show, as tabbables (focus.ts) judges it. */
const shown = (el: Element): boolean =>
  !el.closest('[hidden], [inert]') && ((el as HTMLElement).checkVisibility?.() ?? true);

/**
 * The choices for what is on show, or null for the main map menu. A pop-up
 * menu is over its dialog, the last dialog in the modal layer is the one on
 * top (panels.tsx draws the covered panel under it), and the start screen is
 * over the page until a game starts.
 */
function screenNodes(): ScanNode[] | null {
  const list = [...document.querySelectorAll('.ui-select-popup')].filter(shown).at(-1);
  if (list) return [...optionNodes(list), settingsGroup()];
  const popup = [...document.querySelectorAll('[role="menu"]')].filter(shown).at(-1);
  if (popup) return [...controlNodes(popup), settingsGroup()];
  const dialog = [...document.querySelectorAll('.modal [role="dialog"]')].filter(shown).at(-1);
  if (dialog) {
    // A colony or Europe panel offers its list groups first, then its buttons.
    // A window over it (the build queue, a shop, a question) has no kind of
    // its own here, or another kind, and scans by its controls alone.
    const kind = dialog.getAttribute('data-kind');
    const lists = kind === 'colony' || kind === 'europe' ? panelScanGroups(kind) : [];
    return [...lists, ...controlNodes(dialog), settingsGroup()];
  }
  const start = [...document.querySelectorAll('.start')].filter(shown).at(-1);
  if (start) return [...controlNodes(start), settingsGroup()];
  const skip = document.querySelector<HTMLElement>('#loading [data-loading-skip]:not([hidden])');
  if (skip && shown(skip)) return controlNodes(document.getElementById('loading')!);
  return null;
}

/**
 * Install switch scanning. It starts if the address or the kept choice says
 * so, and Ctrl+Alt+S turns it on or off either way. Returns a way to take it
 * all away again, for tests.
 */
export function installSwitchScan(deps: SwitchScanDeps): () => void {
  let settings: SwitchSettings = switchSettings(location.search, kept());
  const scanner = new Scanner();
  const host = document.createElement('div');
  host.dataset.switchScanHost = '';
  document.body.append(host);
  const root = createRoot(host);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let observer: MutationObserver | undefined;
  let paused = false;
  let highlighted: HTMLElement | null = null;

  function kept(): string | null {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  }
  function keep() {
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      // The choice just is not kept, as with the side panel's.
    }
  }
  // A link that turns scanning on or sets its speed is kept, so the next
  // visit, which may be a plain reload, scans the same way.
  if (new URLSearchParams(location.search).has('switch')) keep();

  function markControl() {
    const node = scanner.current();
    const el = node?.control ?? null;
    if (highlighted && highlighted !== el) highlighted.removeAttribute('data-switch-highlight');
    highlighted = el && el.isConnected ? el : null;
    if (highlighted) {
      highlighted.setAttribute('data-switch-highlight', '');
      highlighted.scrollIntoView?.({ block: 'nearest' });
    }
  }

  function render() {
    if (!settings.on) {
      root.render(null);
      markControlOff();
      return;
    }
    const items = scanner.level();
    const at = Math.max(0, items.indexOf(scanner.current() as ScanNode));
    // Drawn at once, not when React gets round to it: the bar is what the
    // player times the press by, so it must never lag the highlight.
    flushSync(() =>
      root.render(
        <SwitchScanBar path={scanner.path()} items={items} at={at} intervalMs={settings.intervalMs} paused={paused} />,
      ),
    );
    markControl();
  }
  function markControlOff() {
    highlighted?.removeAttribute('data-switch-highlight');
    highlighted = null;
  }

  /** Read what is on show again and hand it to the scanner. */
  function refresh() {
    if (!settings.on) return;
    const screen = screenNodes();
    if (screen) {
      scanner.setRoots(screen);
    } else {
      const main = mainMenu(deps.context());
      const tile = deps.tileMenu?.();
      // Before Scan settings, which stays last wherever it is offered.
      if (tile && main.length) main.splice(main.length - 1, 0, tile);
      scanner.setRoots(main);
    }
    render();
  }

  function schedule() {
    clearTimeout(timer);
    if (!settings.on || paused) return;
    timer = setTimeout(() => {
      if (!document.hidden) {
        refresh();
        scanner.tick();
        render();
      }
      schedule();
    }, settings.intervalMs);
  }

  function setOn(on: boolean) {
    settings = { ...settings, on };
    keep();
    paused = false;
    if (on) {
      observer?.disconnect();
      observer = new MutationObserver((records) => {
        // The bar's own drawing is not a change in what is on show.
        if (records.every((r) => r.target instanceof Element && r.target.closest('[data-switch-scan-host]'))) return;
        refresh();
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['disabled', 'hidden'],
      });
      refresh();
    } else {
      observer?.disconnect();
      observer = undefined;
      render();
    }
    schedule();
  }

  function pick() {
    const highlighted = scanner.current()?.id;
    refresh();
    // The menu changed under the press (a dialog opened, the highlighted
    // choice went): the press was timed for what was shown, so it picks
    // nothing and the scan goes on from what is shown now.
    if (scanner.current()?.id !== highlighted) {
      render();
      schedule();
      return;
    }
    const node = scanner.select();
    if (!node) {
      render();
      schedule();
      return;
    }
    if (node.action) node.action();
    else if (node.command) deps.run(node.command);
    else if (node.control) {
      if (node.control.isConnected && activateControl(node.control) === 'typing') paused = true;
    } else if (node.setting === 'off') {
      setOn(false);
      return;
    } else if (node.setting) {
      const by = node.setting === 'faster' ? -INTERVAL.step : INTERVAL.step;
      settings = { ...settings, intervalMs: clampInterval(settings.intervalMs + by) };
      keep();
    }
    // Whatever the pick opened or changed is read afresh, and the player gets
    // a whole interval on the new level before the highlight moves.
    refresh();
    schedule();
  }

  function onKey(e: KeyboardEvent) {
    // Ctrl+Alt+S turns scanning on or off, on the title screen as in a game.
    if (e.ctrlKey && e.altKey && !e.metaKey && e.key.toLowerCase() === 's' && !e.repeat) {
      e.preventDefault();
      e.stopPropagation();
      setOn(!settings.on);
      return;
    }
    if (!settings.on) return;
    if (paused) {
      // Typing keeps every key but Escape, which hands the page back to the switch.
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        paused = false;
        (document.activeElement as HTMLElement | null)?.blur?.();
        refresh();
        schedule();
      }
      return;
    }
    if (e.key === '[' || e.key === ']') {
      if (inTextField(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const by = e.key === ']' ? -INTERVAL.step : INTERVAL.step;
      settings = { ...settings, intervalMs: clampInterval(settings.intervalMs + by) };
      keep();
      render();
      schedule();
      return;
    }
    if (e.key === 'Escape' && scanner.grouped) {
      e.preventDefault();
      e.stopPropagation();
      scanner.back();
      render();
      schedule();
      return;
    }
    if (!isSwitchKey(e)) return;
    // A key typed into a text field is text, not the switch: a player with a
    // keyboard as well as a switch can still name a colony. The field was
    // reached by picking it, which pauses scanning, or by the dialog itself.
    if (inTextField(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
    pick();
  }

  addEventListener('keydown', onKey, { capture: true });
  if (settings.on) setOn(true);
  return () => {
    removeEventListener('keydown', onKey, { capture: true });
    clearTimeout(timer);
    observer?.disconnect();
    markControlOff();
    root.unmount();
    host.remove();
  };
}
