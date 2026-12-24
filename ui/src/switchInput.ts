import { scan, type ScanEvent, type ScanState } from './switchScanner.ts';

export function attachSwitchInput(
  initial: ScanState,
  intervalMs: number,
  onChange: (state: ScanState, selected: number | null) => void,
  target: Window = window,
) {
  let state = initial;
  let disposed = false;
  const held = new Set<string>();
  function dispatch(event: ScanEvent) {
    if (disposed) return;
    const next = scan(state, event);
    if (next.state === state && next.selected === null) return;
    state = next.state;
    onChange(state, next.selected);
  }
  function keydown(event: KeyboardEvent) {
    if (event.code !== 'Space' && event.code !== 'Enter') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat || held.has(event.code)) return;
    held.add(event.code);
    dispatch({ type: event.code === 'Space' ? 'space' : 'enter' });
  }
  function keyup(event: KeyboardEvent) {
    if (event.code !== 'Space' && event.code !== 'Enter') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    held.delete(event.code);
  }
  function blur() {
    held.clear();
    dispatch({ type: 'park' });
  }
  target.addEventListener('keydown', keydown, true);
  target.addEventListener('keyup', keyup, true);
  target.addEventListener('blur', blur);
  const timer = target.setInterval(() => dispatch({ type: 'tick' }), Math.max(250, intervalMs));
  return {
    dispatch,
    dispose() {
      disposed = true;
      target.clearInterval(timer);
      target.removeEventListener('keydown', keydown, true);
      target.removeEventListener('keyup', keyup, true);
      target.removeEventListener('blur', blur);
      held.clear();
    },
  };
}
