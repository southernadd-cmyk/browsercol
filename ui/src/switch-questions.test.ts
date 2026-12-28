import { describe, expect, it } from 'vite-plus/test';
import { dialogs, type Dialog } from './dialogs';
import { canAnswer, colonyContext } from './switch-colony';
import { questionMenu } from './switch-questions';
import type { GuiEvents, GuiQuestions, TradeItem, TradeOption } from './webgui';

function setup() {
  const queue = dialogs();
  const closed: string[] = [];
  const menu = questionMenu(queue.current, () => undefined);
  /** What main.tsx shows for the dialog on screen. */
  const read = () => {
    const d = queue.current();
    if (!d) throw new Error('No current question');
    return colonyContext(d, canAnswer(d, false), queue.current, (id) => closed.push(id)) ?? menu.read(d);
  };
  const labels = () => read()?.actions.map((a) => a.label);
  const find = (label: string | RegExp) => {
    const a = read()?.actions.find((x) => (typeof label === 'string' ? x.label === label : label.test(x.label)));
    if (!a) throw new Error(`Missing ${label} in ${labels()?.join(', ')}`);
    return a;
  };
  return { queue, read, labels, find, pick: (label: string | RegExp) => find(label).run(), closed };
}
const place = { tile: null, object: null };

describe('several messages at once', () => {
  it('reads them one at a time, and can be closed from any of them', () => {
    const { queue, read, labels, pick } = setup();
    const messages = ['The rebels grow.', 'Jamestown is hungry.', 'A ship arrived.'].map((text) => ({ text }));
    queue.show('messages', { title: 'Turn report', messages, ok: 'OK' } as unknown as GuiEvents['messages']);
    expect(read()?.prompt).toBe('Turn report · 1 of 3 · The rebels grow.');
    expect(labels()).toEqual(['Next message', 'OK']);
    pick('Next message');
    expect(read()?.prompt).toBe('2 of 3 · Jamestown is hungry.');
    pick('Next message');
    expect(labels()).toEqual(['OK', 'First message']);
    pick('First message');
    expect(read()?.prompt).toMatch(/1 of 3/);
    pick('OK');
    expect(queue.current()).toBeNull();
  });
});

describe('attacking', () => {
  const fight: GuiQuestions['preCombat']['ask'] = {
    attacker: 'Dutch Soldier',
    defender: 'French Pioneer',
    offence: [],
    defence: [],
    finalResult: 'Final result',
    offenceResult: '4.5',
    defenceResult: '1.0',
    ok: 'OK',
    cancel: 'Cancel',
    ...place,
  };
  it('says both strengths, backs out first and attacks last', async () => {
    const { queue, read, labels, find, pick } = setup();
    const first = queue.ask('preCombat', fight);
    expect(read()?.prompt).toBe('Dutch Soldier, strength 4.5, against French Pioneer, strength 1.0');
    expect(labels()).toEqual(['Back', 'Attack: 4.5 against 1.0']);
    const stale = find(/^Attack/);
    const key = read()?.key;
    pick('Back');
    expect(await first).toBe(false);
    const second = queue.ask('preCombat', fight);
    expect(read()?.key).not.toBe(key);
    stale.run();
    expect(queue.current()).not.toBeNull();
    pick(/^Attack/);
    expect(await second).toBe(true);
  });
});

describe('a founding father', () => {
  const father = (name: string) => ({
    id: name,
    kind: 'Trade',
    name,
    description: `What ${name} does`,
    born: '',
    text: '',
    keys: [],
  });
  const ask = { title: 'Choose', ok: 'OK', fathers: [father('Smith'), father('Fugger')] };
  it('shows one at a time, comes round again, and chooses the one shown', async () => {
    const { queue, read, labels, find, pick } = setup();
    const reply = queue.ask('father', ask);
    expect(read()?.prompt).toContain('What Smith does');
    expect(labels()).toEqual(['Decide later', 'Next: Fugger', 'Choose Smith']);
    const stale = find('Choose Smith');
    pick('Next: Fugger');
    pick('Next: Smith');
    pick('Next: Fugger');
    stale.run();
    expect(queue.current()).not.toBeNull();
    pick('Choose Fugger');
    expect(await reply).toBe(1);
  });
  it('can wait, and the next question starts at the first', async () => {
    const { queue, labels, pick } = setup();
    const reply = queue.ask('father', ask);
    pick('Next: Fugger');
    pick('Decide later');
    expect(await reply).toBeNull();
    void queue.ask('father', { ...ask, fathers: [father('Smith')] });
    expect(labels()).toEqual(['Decide later', 'Choose Smith']);
  });
});

describe('goods to take or throw away', () => {
  const lot = (name: string, checked = false) => ({
    id: name,
    type: name,
    name,
    amount: 100,
    icon: '',
    label: '',
    checked,
  });
  const ask = { text: 'Take', ok: 'OK', cancel: null, object: null };
  it('takes lots up to the most there is room for, across pages', async () => {
    const { queue, read, find, pick } = setup();
    const goods = ['Sugar', 'Rum', 'Furs', 'Cloth', 'Silver'].map((n) => lot(n));
    const reply = queue.ask('goods', { ...ask, max: 2, goods });
    expect(read()?.actions[0].label).toBe('Cancel');
    pick('2. Rum × 100, not chosen');
    pick('More');
    pick('5. Silver × 100, not chosen');
    pick('First page');
    expect(find('1. Sugar × 100, not chosen').enabled).toBe(false);
    pick('2. Rum × 100, chosen');
    pick('1. Sugar × 100, not chosen');
    expect(read()?.prompt).toBe('Take · Chosen 2 of 2');
    pick('Done: 2 chosen');
    expect(await reply).toEqual([0, 4]);
  });
  it('starts from what the game has chosen, and cancelling takes nothing', async () => {
    const { queue, labels, pick } = setup();
    const reply = queue.ask('goods', { ...ask, max: 1, goods: [lot('Sugar', true)] });
    expect(labels()).toEqual(['Cancel', '1. Sugar × 100, chosen', 'Done: 1 chosen']);
    pick('Cancel');
    expect(await reply).toBeNull();
  });
});

describe('another nation’s offer', () => {
  const item = (kind: TradeItem['kind'], side: TradeItem['side'], text: string, amount = 0) => ({
    kind,
    side,
    key: '',
    amount,
    text,
  });
  const peace = item('stance', null, 'Peace');
  const ask: GuiQuestions['negotiation']['ask'] = {
    title: 'Negotiation',
    context: 'diplomatic',
    version: 1,
    tutorial: null,
    nation: 'Dutch',
    other: 'French',
    stance: { key: 'WAR', name: 'War' },
    gold: { ours: 50, theirs: null },
    cancellable: true,
    items: [peace, item('gold', 'offer', '', 40)],
    options: [],
  };
  it('is told in words, and refused or accepted as it stands', async () => {
    const { queue, read, labels, pick } = setup();
    const refused = queue.ask('negotiation', ask);
    expect(read()?.prompt).toBe('French makes an offer · Relations: Peace · We give 40 gold · They give nothing');
    expect(labels()).toEqual(['Refuse', 'Change the offer', 'Accept']);
    pick('Refuse');
    expect(await refused).toEqual({ status: 'reject', items: ask.items });
    const accepted = queue.ask('negotiation', ask);
    pick('Accept');
    expect(await accepted).toEqual({ status: 'accept', items: ask.items });
  });
  it('cannot be accepted without the gold, and a first meeting can only be accepted', async () => {
    const { queue, labels, find, pick } = setup();
    void queue.ask('negotiation', { ...ask, gold: { ours: 10, theirs: null } });
    expect(find('Accept').enabled).toBe(false);
    pick('Refuse');
    const met = queue.ask('negotiation', {
      ...ask,
      context: 'contact',
      version: 0,
      cancellable: false,
      items: [peace],
    });
    expect(labels()).toEqual(['Change the offer', 'Accept']);
    pick('Accept');
    expect(await met).toEqual({ status: 'propose', items: [peace] });
  });
  const choices = (...names: string[]) => names.map((n) => ({ key: n, amount: 0, text: n }));
  const options: TradeOption[] = [
    {
      kind: 'stance',
      side: null,
      label: 'Relations',
      unique: true,
      choices: [{ key: 'PEACE', amount: 0, text: 'Peace' }],
      empty: null,
    },
    { kind: 'gold', side: 'offer', label: 'Gold', unique: true, max: 50, choices: [], empty: null },
    { kind: 'gold', side: 'demand', label: 'Gold', unique: true, max: 10000, choices: [], empty: null },
    { kind: 'colony', side: 'offer', label: 'Colony', unique: false, choices: [], empty: 'None' },
    {
      kind: 'unit',
      side: 'demand',
      label: 'Unit',
      unique: false,
      choices: choices('A', 'B', 'C', 'D', 'E'),
      empty: null,
    },
  ];
  it('is changed one item at a time, read out, and sent', async () => {
    const { queue, read, labels, pick } = setup();
    const reply = queue.ask('negotiation', { ...ask, options });
    expect(labels()).toEqual(['Refuse', 'Change the offer', 'Accept']);
    pick('Change the offer');
    expect(labels()).toEqual([
      'Back to their offer',
      'We give…',
      'They give…',
      'Relations',
      'Take something out',
      'Review and send',
    ]);
    pick('They give…');
    expect(labels()).toEqual(['Back', 'Gold', 'Unit']);
    pick('Unit');
    pick('More');
    pick('E');
    pick('They give…');
    pick('Unit');
    expect(labels()).toEqual(['Back', 'A', 'B', 'C', 'D']);
    pick('Back');
    pick('Back');
    pick('We give…');
    pick('Gold');
    expect(read()?.prompt).toContain('This replaces 40 gold');
    expect(labels()).toEqual(['Back', '10 gold', '50 gold']);
    pick('10 gold');
    pick('Relations');
    pick('No change');
    pick('Review and send');
    expect(read()?.prompt).toBe('Send this? · We give 10 gold · They give E');
    expect(labels()).toEqual(['Back', 'Send counter-offer']);
    pick('Send counter-offer');
    expect(await reply).toEqual({
      status: 'propose',
      items: [
        { kind: 'unit', side: 'demand', key: 'E', amount: 0, text: 'E' },
        { kind: 'gold', side: 'offer', key: '', amount: 10, text: 'Gold 10' },
      ],
    });
  });
  it('goes back to their offer as it was', async () => {
    const { queue, labels, find, pick } = setup();
    const reply = queue.ask('negotiation', { ...ask, options });
    pick('Change the offer');
    pick('Take something out');
    expect(labels()).toEqual(['Back', 'Ours: 40 gold']);
    const stale = find('Ours: 40 gold');
    pick('Ours: 40 gold');
    stale.run();
    expect(labels()).not.toContain('Take something out');
    pick('Back to their offer');
    pick('Accept');
    expect(await reply).toEqual({ status: 'accept', items: ask.items });
  });
  it('keeps the peace of a first meeting, and asks an unknown treasury only for round amounts', () => {
    const { queue, labels, pick } = setup();
    void queue.ask('negotiation', {
      ...ask,
      context: 'contact',
      version: 0,
      cancellable: false,
      items: [peace],
      options,
    });
    pick('Change the offer');
    expect(labels()).toEqual(['Back to their offer', 'We give…', 'They give…', 'Review and send']);
    pick('They give…');
    pick('Gold');
    expect(labels()).toEqual(['Back', '10 gold', '50 gold', '100 gold', '250 gold', 'More']);
    pick('More');
    expect(labels()).toEqual(['Back', '500 gold', '1000 gold', '2500 gold', '5000 gold', 'First page']);
  });
  it('makes an offer of our own, or leaves without one', async () => {
    const { queue, labels, find, pick } = setup();
    const own = { ...ask, version: 0, items: [], options };
    const left = queue.ask('negotiation', own);
    expect(labels()?.[0]).toBe('Leave without an offer');
    expect(find('Review and send').enabled).toBe(false);
    pick('Leave without an offer');
    expect(await left).toEqual({ status: 'reject', items: [] });
    const sent = queue.ask('negotiation', own);
    pick('Relations');
    pick(/^Peace: /);
    pick('Review and send');
    pick('Propose treaty');
    expect(await sent).toEqual({ status: 'propose', items: [{ ...peace, key: 'PEACE' }] });
  });
  it('cannot send gold a side does not have', () => {
    const { queue, read, find, pick } = setup();
    void queue.ask('negotiation', { ...ask, gold: { ours: 10, theirs: null }, options });
    pick('Change the offer');
    expect(read()?.prompt).toContain('Dutch cannot pay 40 gold');
    expect(find('Review and send').enabled).toBe(false);
  });
});

describe('the other questions', () => {
  it('asks for tribute in amounts, the refusal first', async () => {
    const { queue, labels, pick } = setup();
    const ask = { text: 'How much?', value: '10', ok: 'OK', cancel: 'Cancel', tile: null, naming: true };
    const reply = queue.ask('input', ask);
    expect(labels()).toEqual(['Cancel', '10', '5', '3']);
    pick('5');
    expect(await reply).toBe('5');
    void queue.ask('input', { ...ask, value: '1' });
    expect(labels()).toEqual(['Cancel', '1']);
  });
  it('ends the turn or not', async () => {
    const { queue, labels, pick } = setup();
    const ask = { header: 'End', text: 'End the turn?', ok: null, cancel: null, units: [] };
    const stay = queue.ask('endTurn', ask);
    expect(labels()).toEqual(['Cancel', 'End turn']);
    pick('Cancel');
    expect(await stay).toEqual({ status: 'cancel' });
    const end = queue.ask('endTurn', ask);
    pick('End turn');
    expect(await end).toEqual({ status: 'ok' });
  });
  it('declares independence with the suggested names, or not', async () => {
    const { queue, labels, pick } = setup();
    const fields = [
      { label: 'Nation', value: 'Free Dutch' },
      { label: 'Country', value: 'New Holland' },
    ];
    const reply = queue.ask('names', { title: 'Independence', text: 'Sure?', fields, ok: 'Yes', cancel: 'No' });
    expect(labels()).toEqual(['No', 'Yes']);
    pick('Yes');
    expect(await reply).toEqual(['Free Dutch', 'New Holland']);
    const signed = queue.ask('declaration', { name: 'Ana', title: 'Declaration' });
    pick('Continue');
    expect(await signed).toBe(true);
  });
  it('pages the places to go to, and answers with the place’s own number', async () => {
    const { queue, read, labels, pick } = setup();
    const to = (text: string, foreign = false) => ({
      text,
      foreign,
      enabled: true,
      ok: false,
      cancel: false,
      default: false,
    });
    const choices = [to('Paris', true), ...['A', 'B', 'C', 'D', 'E'].map((n) => to(n))];
    const reply = queue.ask('choice', { text: 'Go to', cancel: 'Cancel', choices, onlyMine: 'Only mine', ...place });
    expect(labels()).toEqual(['Cancel', 'A', 'B', 'C', 'D', 'More', 'Show all destinations']);
    pick('More');
    expect(labels()).toContain('E');
    pick('Show all destinations');
    expect(read()?.actions[1].label).toBe('Paris');
    pick('Only mine');
    pick('More');
    pick('E');
    expect(await reply).toBe(5);
  });
});

describe('a way out of every panel', () => {
  const panels = {
    tilePanel: { title: 'Plains', rows: [] },
    indianSettlement: { name: 'Cuzco', kind: 'Inca Capital', tension: null },
    workProduction: { title: 'Farmer', finalResult: 'Final', result: '3' },
    colopedia: { name: 'Plains', description: 'Flat' },
    highScores: { text: null, scores: [] },
    findSettlement: { title: 'Find' },
    tradeRoutes: { title: 'Routes' },
    options: { title: 'Options' },
    report: { title: 'Report' },
    information: { text: 'News', ok: 'OK' },
    error: { text: 'Oops', ok: 'OK' },
    eventPanel: { header: 'Event', ok: 'OK' },
  };
  it.each(Object.entries(panels))('closes %s', (kind: string, event: object) => {
    const { queue, read } = setup();
    queue.show(kind as 'report', event as unknown as GuiEvents['report']);
    expect(read()?.blocked).toBe(false);
    expect(read()?.prompt).toBeTruthy();
    read()!.actions[0].run();
    expect(queue.current()).toBeNull();
  });
  it('closes a colony a scout looked at itself, and leaves our own to the engine', () => {
    const { queue, pick, closed } = setup();
    const colony = { id: 'colony:1', name: 'Quebec', readOnly: true } as GuiEvents['colony'];
    queue.show('colony', colony);
    pick('Return to map');
    expect(queue.current()).toBeNull();
    queue.show('colony', { ...colony, readOnly: false });
    pick('Return to map');
    expect(closed).toEqual(['colony:1']);
  });
  it('leaves the warehouse as it was', async () => {
    const { queue, pick } = setup();
    const reply = queue.ask('warehouse', { title: 'Warehouse' } as GuiQuestions['warehouse']['ask']);
    pick('Close without changes');
    expect(await reply).toBeNull();
  });
  it('leaves only a text field the player opened to whoever opened it', () => {
    const { queue, read } = setup();
    void queue.ask('input', {
      text: 'Rename',
      value: 'Plymouth',
      ok: 'OK',
      cancel: 'Cancel',
      tile: null,
      naming: false,
    });
    expect(read()).toBeNull();
    expect((queue.current() as Dialog).kind).toBe('input');
  });
});
