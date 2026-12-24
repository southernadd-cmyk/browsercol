import { useLayoutEffect, useRef, useState } from 'react';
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
  actions: readonly SwitchAction[];
};

type Props = {
  context: SwitchContext;
  readContext: () => SwitchContext;
  close: () => void;
};

const interval = 2000;

// A context key includes the current game turn and unit, as well as the enabled action set.
function signature(context: SwitchContext) {
  return JSON.stringify([context.key, context.blocked, context.actions.map((a) => [a.id, a.enabled])]);
}

export function SwitchPanel({ context, readContext, close }: Props) {
  const [mode, setMode] = useState<ScanMode>('auto');
  const [state, setState] = useState(() => createScanner('auto', 0));
  const key = signature(context);
  const choices = [
    ...context.actions,
    {
      id: 'mode',
      label: mode === 'auto' ? 'Use two switches' : 'Use one switch',
      enabled: true,
      run: () => setMode(mode === 'auto' ? 'manual' : 'auto'),
    },
    { id: 'exit', label: 'Switch controls off', enabled: true, run: close },
  ];
  const enabled = context.blocked ? [] : choices.filter((a) => a.enabled);
  const current = useRef({ key, enabled, readContext, mode });
  const controller = useRef<ReturnType<typeof attachSwitchInput> | null>(null);
  const initial = useRef(mode);
  useLayoutEffect(() => {
    current.current = { key, enabled, readContext, mode };
  });
  useLayoutEffect(() => {
    const input = attachSwitchInput(
      createScanner(initial.current, 0),
      interval,
      (next, selected) => {
        const now = current.current;
        // React may not have committed a map/dialog update yet. Never run a stale choice.
        if (signature(now.readContext()) !== now.key) {
          if (selected !== null) input.dispatch({ type: 'reset', count: 0 });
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
    return () => {
      controller.current = null;
      input.dispose();
    };
  }, []);
  useLayoutEffect(() => {
    controller.current?.dispatch({ type: 'mode', mode, count: current.current.enabled.length });
  }, [key, mode]);

  const highlighted = enabled[state.index]?.id;
  const status = context.blocked
    ? 'Dialog open. Map scanning paused; use the dialog controls.'
    : state.parked
      ? 'Parked. Enter resumes.'
      : state.braked
        ? 'Braked. Space resumes; Enter selects a highlighted choice.'
        : highlighted
          ? 'Highlighted: ' + enabled[state.index]?.label
          : 'Neutral stop. No action selected.';
  const choose = (action: SwitchAction) => {
    if (!context.blocked && signature(readContext()) === key && action.enabled) {
      controller.current?.dispatch({ type: 'reset', count: enabled.length });
      action.run();
    }
  };
  return (
    <section className="switch-panel" aria-label="Switch controls" data-switch-mode={mode}>
      <div className="switch-caption">
        <strong>{mode === 'auto' ? 'One switch' : 'Two switches'}</strong>
        <span>{mode === 'auto' ? 'Enter selects · Space brakes / resumes' : 'Space advances · Enter selects'}</span>
        <span role="status">{status}</span>
      </div>
      <div className="switch-choices">
        {choices.map((action) => (
          <button
            type="button"
            key={action.id}
            disabled={context.blocked || !action.enabled}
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
