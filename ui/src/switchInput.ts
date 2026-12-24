import { scan, type ScanEvent, type ScanState } from './switchScanner.ts';

export function attachSwitchInput(
  initial: ScanState,
  intervalMs: number,
  onChange: (state: ScanState, selected: number | null) => void,
  target: Window = window,
  canCapture: () => boolean = () => true,
) {
  let state = initial;
  let disposed = false;
  const held = new Set<string>();
  const captured = new Set<string>();
  function dispatch(event: ScanEvent) {
    if (disposed) return;
    const next = scan(state, event);
    if (next.state === state && next.selected === null) return;
    state = next.state;
    onChange(state, next.selected);
  }
  function keydown(event: KeyboardEvent) {
    if (event.code !== 'Space' && event.code !== 'Enter') return;
    if (!canCapture() && !held.has(event.code) && !event.repeat) {
      held.add(event.code);
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!canCapture() || event.repeat || held.has(event.code)) return;
    held.add(event.code);
    captured.add(event.code);
    dispatch({ type: event.code === 'Space' ? 'space' : 'enter' });
  }
  function keyup(event: KeyboardEvent) {
    if (event.code !== 'Space' && event.code !== 'Enter') return;
    const consumed = captured.delete(event.code);
    held.delete(event.code);
    if (!canCapture() && !consumed) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function blur() {
    held.clear();
    captured.clear();
    dispatch({ type: 'park' });
  }
  function visibility() {
    if (target.document?.hidden) blur();
  }
  target.document?.addEventListener('visibilitychange', visibility);
  target.addEventListener('keydown', keydown, true);
  target.addEventListener('keyup', keyup, true);
  target.addEventListener('blur', blur);
  const timer = target.setInterval(
    () => {
      if (canCapture()) dispatch({ type: 'tick' });
    },
    Math.max(250, intervalMs),
  );
  return {
    dispatch,
    dispose() {
      disposed = true;
      target.clearInterval(timer);
      target.removeEventListener('keydown', keydown, true);
      target.removeEventListener('keyup', keyup, true);
      target.removeEventListener('blur', blur);
      target.document?.removeEventListener('visibilitychange', visibility);
      held.clear();
      captured.clear();
    },
  };
}
