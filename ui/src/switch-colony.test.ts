import { describe, expect, it } from 'vite-plus/test';
import { dialogs } from './dialogs';
import { canAnswer, colonyContext } from './switch-colony';
import type { GuiEvents } from './webgui';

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

describe('questions on the map', () => {
  const map = () => {
    const queue = dialogs();
    const current = () => {
      const d = queue.current();
      if (!d) throw new Error('No current question');
      return d;
    };
    const read = () => colonyContext(current(), canAnswer(current(), false), queue.current, () => undefined);
    const labels = () => read()?.actions.map((a) => a.label);
    const pick = (label: string) => {
      const found = read()?.actions.find((a) => a.label === label);
      if (!found) throw new Error('Missing ' + label);
      return found;
    };
    return { queue, read, labels, pick };
  };
  const row = { text: 'Dutch Soldier', enabled: true, ok: false, cancel: false, default: false };
  const place = { tile: null, object: null };

  it('offers everyone aboard when the ship lands, with None first', async () => {
    const { queue, read, labels, pick } = map();
    const choices = [row, { ...row, text: 'Dutch Pioneer' }, { ...row, text: 'All' }];
    const ask = { text: 'Do you wish to disembark?', cancel: 'None', choices, ...place };
    const all = queue.ask('choice', ask);
    expect(read()).toMatchObject({ blocked: false, prompt: ask.text });
    expect(labels()).toEqual(['None', 'Dutch Soldier', 'Dutch Pioneer', 'All']);
    const stale = pick('All');
    stale.run();
    expect(await all).toBe(2);
    const none = queue.ask('choice', ask);
    stale.run();
    pick('None').run();
    expect(await none).toBeNull();
  });

  it('invents a cancel only when nothing else could answer', async () => {
    const { queue, labels, pick } = map();
    const ask = { text: 'Well?', cancel: null, ...place };
    const choice = queue.ask('choice', { ...ask, choices: [row] });
    expect(labels()).toEqual(['Dutch Soldier']);
    pick('Dutch Soldier').run();
    expect(await choice).toBe(0);
    const stuck = queue.ask('choice', { ...ask, choices: [{ ...row, enabled: false }] });
    pick('Cancel').run();
    expect(await stuck).toBeNull();
    const confirm = queue.ask('confirm', { ...ask, ok: 'OK', defaultOk: true, header: null });
    expect(labels()).toEqual(['OK']);
    pick('OK').run();
    expect(await confirm).toBe(true);
  });

  it('closes the landing picture and the messages that follow', async () => {
    const { queue, labels, pick } = map();
    const landing = queue.ask('event', { header: 'Landfall', image: null, footer: null, ok: 'Close' });
    expect(labels()).toEqual(['Close']);
    pick('Close').run();
    expect(await landing).toBe(true);
    const event = { title: 'Report', messages: [], ok: 'OK', popup: false } as unknown as GuiEvents['messages'];
    queue.show('messages', event);
    pick('OK').run();
    expect(queue.current()).toBeNull();
  });

  it('accepts a name the game offers, and leaves other text fields and dialogs alone', async () => {
    const { queue, read, pick } = map();
    const name = queue.ask('input', { ...ask, value: 'New Holland', naming: true });
    pick('Use name: New Holland').run();
    expect(await name).toBe('New Holland');
    for (const opened of [{ value: 'Plymouth' }, { value: 'Plymouth', naming: false }, { value: ' ', naming: true }]) {
      void queue.ask('input', { ...ask, ...opened });
      expect(read()).toBeNull();
      queue.current()?.done(null as never);
    }
    void queue.ask('names', {} as never);
    expect(read()).toBeNull();
  });
});
