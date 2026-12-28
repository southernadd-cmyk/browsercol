import type { Dialog } from './dialogs';
import type { SwitchAction, SwitchContext } from './switch-panel';

// A text field belongs to whoever opened it, unless the game itself asks and offers an answer to take.
export function canAnswer(dialog: Dialog, founding: boolean): boolean {
  return founding || dialog.kind !== 'input' || (!!dialog.ask.naming && !!dialog.ask.value?.trim());
}

// Keep the existing scanner alive while the engine waits for a reply. A new
// question, even one with the same buttons, always starts from neutral.
export function colonyContext(
  dialog: Dialog,
  reply: boolean,
  current: () => Dialog | null,
  close: (id: string) => void,
): SwitchContext | null {
  const action = (id: string, label: string, run: () => void, enabled = true): SwitchAction => ({
    id: 'colony-' + id,
    label,
    enabled,
    run: () => {
      if (enabled && current() === dialog) run();
    },
  });
  const panel = (prompt: string, actions: SwitchAction[]): SwitchContext => ({
    key: JSON.stringify(['colony', dialog.id, dialog.kind, prompt]),
    blocked: false,
    prompt,
    actions,
  });

  // The panel may arrive after the final map. Use the same close request as the
  // colony's own button, so the engine can still ask about an unfinished queue.
  if (dialog.kind === 'colony') {
    const { name, id, readOnly } = dialog.event;
    // A colony a scout looked at is not the engine's to close.
    return panel(name, [action('close', 'Return to map', () => (readOnly ? dialog.done() : close(id)))]);
  }
  if (!reply) return null;
  switch (dialog.kind) {
    case 'confirm': {
      const { text, ok, cancel } = dialog.ask;
      // Like the dialog, leave out a cancel the game does not offer, unless there would be no answer at all.
      return panel(text, [
        ...(cancel === null && ok !== null ? [] : [action('cancel', cancel ?? 'Cancel', () => dialog.done(false))]),
        ...(ok === null ? [] : [action('accept', ok, () => dialog.done(true))]),
      ]);
    }
    case 'choice': {
      const { text, choices, cancel, onlyMine } = dialog.ask;
      if (onlyMine !== undefined) return null;
      const cancelIndex = choices.findIndex((c) => c.cancel && c.enabled);
      const buttons = choices.flatMap((c, index) =>
        c.cancel ? [] : [action('option-' + index, c.text, () => dialog.done(index), c.enabled)],
      );
      const offered = cancelIndex < 0 ? cancel : choices[cancelIndex].text;
      const back = offered ?? (buttons.some((b) => b.enabled) ? null : 'Cancel');
      if (back !== null) {
        buttons.unshift(action('cancel', back, () => dialog.done(cancelIndex < 0 ? null : cancelIndex)));
      }
      return panel(text, buttons);
    }
    case 'input': {
      const { text, value, cancel } = dialog.ask;
      const name = value?.trim() ?? '';
      // Tribute: the game suggests the most there is to ask for.
      const most = /^\d+$/.test(name) ? Number(name) : 0;
      if (most > 0) {
        const amounts = [...new Set([most, Math.ceil(most / 2), Math.ceil(most / 4)])];
        return panel(text, [
          action('cancel', cancel ?? 'Cancel', () => dialog.done(null)),
          ...amounts.map((n) => action('amount-' + n, String(n), () => dialog.done(String(n)))),
        ]);
      }
      return panel(text, [
        action('cancel', cancel ?? 'Cancel', () => dialog.done(null)),
        action('name', name ? 'Use name: ' + name : 'No suggested name', () => dialog.done(name), !!name),
      ]);
    }
    case 'information':
    case 'error':
      return panel(dialog.event.text, [action('ok', dialog.event.ok, () => dialog.done())]);
    case 'event':
      return panel(dialog.ask.header, [action('ok', dialog.ask.ok, () => dialog.done(true))]);
    case 'eventPanel':
      return panel(dialog.event.header, [action('ok', dialog.event.ok, () => dialog.done())]);
    case 'messages': {
      const { title, messages, ok } = dialog.event;
      // Several are read one at a time: switch-questions.ts.
      if (messages.length > 1) return null;
      return panel(messages[0]?.text ?? title ?? 'No messages', [action('ok', ok, () => dialog.done())]);
    }
    default:
      return null;
  }
}
