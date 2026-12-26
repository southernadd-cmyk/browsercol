import { describe, expect, it } from 'vite-plus/test';
import { dialogs } from './dialogs';
import { colonyContext } from './switch-colony';

const ask = { text: 'Name your colony', value: 'Plymouth', ok: 'OK', cancel: 'Cancel', tile: 'tile:7' };

function setup() {
  const queue = dialogs();
  const closed: string[] = [];
  const read = (founding = true) => {
    const d = queue.current();
    if (!d) throw new Error('No current question');
    return colonyContext(d, founding, queue.current, (id) => closed.push(id));
  };
  const action = (id: string) => {
    const button = read()?.actions.find((a) => a.id === 'colony-' + id);
    if (!button) throw new Error('Missing ' + id);
    return button;
  };
  return { queue, read, action, closed };
}

describe('founding with switches', () => {
  it('puts cancel first and cannot answer a replacement question with an old selection', async () => {
    const { queue, read, action } = setup();
    const first = queue.ask('input', ask);
    expect(read(false)).toBeNull();
    expect(read()?.actions[0].id).toBe('colony-cancel');
    const old = action('name');
    const key = read()?.key;
    action('cancel').run();
    expect(await first).toBeNull();
    const next = queue.ask('input', ask);
    expect(read()?.key).not.toBe(key);
    old.run();
    expect(queue.current()?.kind).toBe('input');
    action('name').run();
    expect(await next).toBe('Plymouth');
  });

  it('leaves a missing name for the player and keeps cancellation available', async () => {
    const { queue, action } = setup();
    const reply = queue.ask('input', { ...ask, value: null });
    expect(action('name').enabled).toBe(false);
    action('name').run();
    action('cancel').run();
    expect(await reply).toBeNull();
  });

  it('returns the original choice index, including disabled entries in the numbering', async () => {
    const { queue, action, read } = setup();
    const choice = { text: 'Pay', enabled: false, ok: false, cancel: false, default: false };
    const reply = queue.ask('choice', {
      text: 'Claim land?',
      tile: 'tile:7',
      object: null,
      cancel: 'Cancel',
      choices: [choice, { ...choice, text: 'Claim', enabled: true }],
    });
    expect(read()?.actions[0].id).toBe('colony-cancel');
    expect(action('option-0').enabled).toBe(false);
    action('option-0').run();
    action('option-1').run();
    expect(await reply).toBe(1);
  });
});
