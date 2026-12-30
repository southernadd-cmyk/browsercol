import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { leaveForHub } from './hub-profile';
import { hubParent, initialSwitchPreferences, subscribeSwitchPreferences } from './switch-preferences';
import { speakSwitchLabel } from './switch-speech';
import { attachSwitchInput } from './switchInput';
import { createScanner, type ScanMode } from './switchScanner';
import './switch-panel.css';

export type SwitchAction = {
  id: string;
  label: string;
  enabled: boolean;
  run: () => void;
};

export type SwitchContext = {
  key: string;
  blocked: boolean;
  busy?: boolean;
  prompt?: string;
  /** What to say of a page with no prompt: what happened, and what the choices are about. */
  say?: string;
  actions: readonly SwitchAction[];
};

// The standalone choice lives across the title, setup and game. Hub settings still win in an embed.
export type SwitchAccess = {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  mode: ScanMode;
  setMode: (mode: ScanMode) => void;
};

type Props = {
  context: SwitchContext;
  readContext: () => SwitchContext;
  close: () => void;
  /** Leaving for the hub, which takes the place of `close` there: what is asked first, and what to do then. */
  leave?: { prompt: string; run: () => void };
  access?: SwitchAccess;
  children?: ReactNode;
};

// A context key includes the current game turn and unit, as well as the enabled action set.
function signature(context: SwitchContext) {
  // A slot can keep its id while the choice or the question it answers changes.
  return JSON.stringify([
    context.key,
    context.blocked,
    !!context.busy,
    context.prompt,
    context.actions.map((a) => [a.id, a.enabled, a.label]),
  ]);
}

const LEAVE = { prompt: 'Leave the game and go back to the hub?', run: () => void leaveForHub() };

export function SwitchPanel(props: Props) {
  const { close, leave = LEAVE, access, children } = props;
  const [leaving, setLeaving] = useState(false);
  const asking: SwitchContext = {
    key: 'leave-for-hub',
    blocked: false,
    prompt: leave.prompt,
    actions: [
      { id: 'leave-back', label: 'Back', enabled: true, run: () => setLeaving(false) },
      {
        id: 'leave-confirm',
        label: 'Exit to hub',
        enabled: true,
        run: () => {
          setLeaving(false);
          leave.run();
        },
      },
    ],
  };
  const context = leaving ? asking : props.context;
  const readContext = leaving ? () => asking : props.readContext;
  const [prefs, setPrefs] = useState(() => initialSwitchPreferences());
  const [localMode, setMode] = useState<ScanMode>('auto');
  const hosted = hubParent() !== null;
  const mode: ScanMode = hosted ? (prefs.autoScan ? 'auto' : 'manual') : (access?.mode ?? localMode);
  const [state, setState] = useState(() => createScanner('auto', 0));
  const key = signature(context);
  const text = (context.prompt ?? context.say ?? '').replaceAll(' · ', '. ');
  const [repeats, setRepeats] = useState(0);
  const choices = [
    ...context.actions,
    ...(prefs.ttsEnabled && text
      ? [{ id: 'say-again', label: 'Say it again', enabled: true, run: () => setRepeats((n) => n + 1) }]
      : []),
    ...(leaving
      ? []
      : hosted
        ? [{ id: 'exit', label: 'Exit to hub', enabled: true, run: () => setLeaving(true) }]
        : [
            {
              id: 'mode',
              label: mode === 'auto' ? 'Use two switches' : 'Use one switch',
              enabled: true,
              run: () => (access?.setMode ?? setMode)(mode === 'auto' ? 'manual' : 'auto'),
            },
            { id: 'exit', label: 'Switch controls off', enabled: true, run: close },
          ]),
  ];
  const enabled = context.blocked || context.busy ? [] : choices.filter((a) => a.enabled);
  const current = useRef({ key, enabled, readContext, mode });
  const controller = useRef<ReturnType<typeof attachSwitchInput> | null>(null);
  const initial = useRef({ mode, prefs });
  useLayoutEffect(() => subscribeSwitchPreferences(initial.current.prefs, setPrefs), []);
  useLayoutEffect(() => {
    current.current = { key, enabled, readContext, mode };
  });
  useLayoutEffect(() => {
    const input = attachSwitchInput(
      createScanner(initial.current.mode, 0, initial.current.prefs),
      initial.current.prefs.scanInterval,
      (next, selected) => {
        const now = current.current;
        // React may not have committed a map/dialog update yet. Never run a stale choice.
        if (signature(now.readContext()) !== now.key) {
          // A transient update may roll back without a new render. Keep the committed
          // count and return to neutral so the next deliberate press can still scan.
          if (selected !== null || next.index >= 0) input.dispatch({ type: 'reset', count: now.enabled.length });
          setState(createScanner(now.mode, 0));
          return;
        }
        setState(next);
        if (selected !== null) now.enabled[selected]?.run();
      },
      window,
      () => !current.current.readContext().blocked,
    );
    controller.current = input;
    input.configure(initial.current.prefs.scanInterval, initial.current.prefs.inputSensitivity);
    return () => {
      controller.current = null;
      input.dispose();
    };
  }, []);
  useLayoutEffect(() => {
    controller.current?.dispatch({
      type: 'mode',
      mode,
      count: current.current.enabled.length,
      options: { spaceBrake: prefs.spaceBrake, parking: prefs.parking, loopsBeforeParking: prefs.loopsBeforeParking },
    });
  }, [key, mode, enabled.length, prefs.spaceBrake, prefs.parking, prefs.loopsBeforeParking]);
  useLayoutEffect(() => {
    controller.current?.configure(prefs.scanInterval, prefs.inputSensitivity);
  }, [prefs.scanInterval, prefs.inputSensitivity]);

  // The game's windows stop above the panel (modal.css).
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    if (!box.current || typeof ResizeObserver !== 'function') return;
    let frame = 0;
    // In the next frame, as a window that changes size within the observer's own call is a page error (frame.tsx).
    const watch = new ResizeObserver(([entry]) => {
      cancelAnimationFrame(frame);
      const height = `${Math.ceil(entry.borderBoxSize[0].blockSize)}px`;
      frame = requestAnimationFrame(() => root.setProperty('--switch-h', height));
    });
    watch.observe(box.current);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
      root.removeProperty('--switch-h');
    };
  }, []);

  const highlighted = enabled[state.index]?.id;
  const label = enabled[state.index]?.label;
  // The question is said once, at the neutral stop before the choices; coming round to neutral again is silent.
  const question = JSON.stringify([key, text, repeats]);
  const said = useRef('');
  const waiting = context.blocked || !!context.busy;
  useLayoutEffect(() => {
    if (waiting) said.current = '';
    if (waiting || state.parked || !prefs.ttsEnabled) return;
    if (!label && (!text || said.current === question)) return;
    if (!label) said.current = question;
    // Automatic scanning always lets a question finish: the first highlight would cut it off.
    if (prefs.waitForSpeech || !label) controller.current?.dispatch({ type: 'speech', active: true });
    const cancel = speakSwitchLabel(label ?? text, prefs, () => {
      controller.current?.dispatch({ type: 'speech', active: false });
    });
    return () => {
      cancel();
      controller.current?.dispatch({ type: 'speech', active: false });
    };
  }, [label, text, question, waiting, state.parked, prefs]);

  const status = context.blocked
    ? 'Dialog open. Map scanning paused; use the dialog controls.'
    : context.busy
      ? 'Waiting for the game to finish the command.'
      : state.parked
        ? 'Parked. Press your select switch to resume.'
        : state.braked
          ? 'Paused. Press your pause switch to resume, or your select switch to choose the highlighted action.'
          : highlighted
            ? 'Highlighted: ' + enabled[state.index]?.label
            : 'Neutral stop. No action selected.';
  const choose = (action: SwitchAction) => {
    if (!context.blocked && !context.busy && signature(readContext()) === key && action.enabled) {
      controller.current?.dispatch({ type: 'reset', count: enabled.length });
      action.run();
    }
  };
  return (
    <section
      ref={box}
      className="switch-panel"
      aria-label="Switch controls"
      data-switch-mode={mode}
      data-switch-dialog={context.prompt !== undefined || undefined}
      data-switch-contrast={prefs.highContrast || undefined}
      data-switch-large={prefs.largeText || undefined}
      data-switch-reduced={prefs.reducedMotion || undefined}
      data-switch-colour={prefs.highlight}
    >
      <div className="switch-caption">
        <strong>{mode === 'auto' ? 'One switch' : 'Two switches'}</strong>
        <span>
          {mode === 'auto'
            ? 'Wait for the highlight, then press your switch to choose.'
            : 'Next switch moves · Select switch chooses'}
        </span>
        <span role="status">{status}</span>
      </div>
      {context.prompt === undefined ? children : <div role="alert">{context.prompt}</div>}
      <div className="switch-choices">
        {choices.map((action) => (
          <button
            type="button"
            key={action.id}
            data-switch-action={action.id}
            disabled={context.blocked || context.busy || !action.enabled}
            data-scan-highlight={highlighted === action.id || undefined}
            onClick={() => choose(action)}
          >
            {action.label}
          </button>
        ))}
      </div>
    </section>
  );
}
