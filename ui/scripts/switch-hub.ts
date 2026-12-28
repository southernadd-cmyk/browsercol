// The game inside the Switch Game Hub (BC14b), which saves.ts plays last: a stand-in hub page, as docs/PROTOCOL.md of
// the hub has it, opens the game for one player and then another. Each finds only their own games, leaving saves first,
// clearing one player leaves the other's games and those made outside the hub, and an address the hub did not make
// keeps nothing.
import type { Frame, Page } from 'playwright-core';

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const database = (id: string) => `switch-hub-save-v1:${id}:browsercol:files`;
const HUB = `<!doctype html><title>Hub</title><script>
  window.left = 0;
  window.NarbeScanManager = { getSettings: () => ({ autoScan: false }) };
  window.NarbeVoiceManager = { getSettings: () => ({ ttsEnabled: false }) };
  addEventListener('message', (e) => {
    const frame = document.querySelector('iframe');
    if (e.source !== frame?.contentWindow || e.data?.action !== 'focusBackButton') return;
    frame.remove();
    window.left++;
  });
</script>`;

export async function switchHub(page: Page, url: string): Promise<string> {
  const hub = new URL('/switch/', url).href;
  // By its path: common.ts adds Firefox's renderer to every address opened, and the frame's needs it too.
  await page.route(
    (to) => to.pathname === '/switch/',
    (route) => route.fulfill({ contentType: 'text/html', body: HUB }),
  );
  const renderer = page.context().browser()?.browserType().name() === 'firefox' ? '&renderer=canvas2d' : '';

  /** The names of the saves in a database, or null when there is no such database. */
  const saves = (name: string) =>
    page.evaluate(async (n) => {
      if (!(await indexedDB.databases()).some((d) => d.name === n)) return null;
      const db = await new Promise<IDBDatabase>((ok, fail) => {
        const r = indexedDB.open(n);
        r.onsuccess = () => ok(r.result);
        r.onerror = () => fail(r.error ?? new Error('no database'));
      });
      const all = await new Promise<{ name: string }[]>((ok, fail) => {
        const r = db.transaction('saves').objectStore('saves').getAll();
        r.onsuccess = () => ok(r.result as { name: string }[]);
        r.onerror = () => fail(r.error ?? new Error('no saves'));
      });
      db.close();
      return all.map((s) => s.name).sort();
    }, name);
  const settings = () => page.evaluate(() => Object.keys(localStorage).sort());

  /** Open the game in the hub's frame, as the hub does. */
  const launch = async (id: string, query: string): Promise<Frame> => {
    await page.evaluate((src) => {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
      frame.src = src;
      frame.onload = () => frame.contentWindow!.focus();
      document.body.append(frame);
    }, `${url}?${query}&hubProfile=${id}${renderer}`);
    const frame = await (await page.locator('iframe').elementHandle())?.contentFrame();
    if (!frame) throw new Error('the hub has no game frame');
    await frame.waitForSelector('[data-switch-action=exit]:not(:disabled)', { timeout: 300000 });
    return frame;
  };
  const pick = async (frame: Frame, id: string) => {
    const target = frame.locator(`[data-switch-action="${id}"]:not(:disabled)`);
    await target.waitFor({ timeout: 60000 });
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Space', { delay: 10 });
      const lit = (await target.getAttribute('data-scan-highlight')) === 'true';
      // The hub's players have a filter that drops a press within 50 ms of the last.
      await page.waitForTimeout(60);
      if (lit) return page.keyboard.press('Enter', { delay: 10 });
    }
    throw new Error(`switch scan missed ${id}`);
  };
  const left = async (before: number) => {
    await page.waitForFunction((n) => (window as unknown as { left: number }).left === n + 1, before, {
      timeout: 60000,
      label: 'the game asks the hub to close it',
    });
  };
  const exits = () => page.evaluate(() => (window as unknown as { left: number }).left);
  const leave = async (frame: Frame) => {
    const before = await exits();
    await pick(frame, 'exit');
    await pick(frame, 'leave-confirm');
    return before;
  };
  /** Wait for the first map, answering what the game says as it starts. */
  const begun = (frame: Frame) =>
    frame.waitForSelector('[data-switch-action=menu]:not(:disabled)', { timeout: 300000 });

  // What the game keeps outside the hub: there before, and untouched after.
  await page.goto(hub);
  await page.evaluate(async () => {
    localStorage.setItem('freecol.prefs', '{"theme":"shared"}');
    await new Promise<void>((ok, fail) => {
      const r = indexedDB.open('freecol-saves', 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('saves', { keyPath: 'id', autoIncrement: true }).add({ name: 'Outside', date: 1 });
        r.result.createObjectStore('blobs');
      };
      r.onsuccess = () => (r.result.close(), ok());
      r.onerror = () => fail(r.error ?? new Error('no database'));
    });
  });
  const shared = await settings();
  const outside = async (when: string) => {
    const names = await saves('freecol-saves');
    if (names?.join() !== 'Outside') throw new Error(`${when}, the saves outside the hub are ${String(names)}`);
    const others = (await settings()).filter((k) => !k.startsWith('switch-hub-save-v1:'));
    if (others.join() !== shared.join()) throw new Error(`${when}, the shared settings are ${others.join()}`);
  };

  // One player plays, saves and leaves.
  let game = await launch(A, 'skipstart');
  await begun(game);
  await pick(game, 'menu');
  await pick(game, 'game');
  await pick(game, 'game-save');
  await game.waitForSelector('[data-switch-game-page=saved]', { timeout: 60000 });
  await left(await leave(game));
  const mine = await saves(database(A));
  if (!mine?.some((n) => /, turn 1 /.test(n))) throw new Error(`the first player's saves are ${String(mine)}`);
  await outside('after the first player');

  // Another finds nothing to continue, plays, and leaves with a change no save holds: it is saved first.
  game = await launch(B, 'new=');
  if (await game.locator('[data-switch-action=continue]').isEnabled())
    throw new Error("the second player is offered another's game");
  await left(await leave(game));
  game = await launch(B, 'skipstart');
  await begun(game);
  await pick(game, 'menu');
  await pick(game, 'next');
  await left(await leave(game));
  if (!(await saves(database(B)))?.length) throw new Error('the second player left with no save');
  if ((await saves(database(A)))?.join() !== mine.join()) throw new Error("the first player's saves changed");

  // The first goes on with their own game, through the game's own reload, which keeps whose it is.
  game = await launch(A, 'new=');
  await pick(game, 'continue');
  await game.waitForURL(/[?&]load=\d+/, { timeout: 60000 });
  await begun(game);
  if (new URL(game.url()).searchParams.get('hubProfile') !== A) throw new Error(`the reload lost the player`);

  // The hub clears that player with the game still open: the game's page and Worker both let go of the database.
  const cleared = await page.evaluate(
    (name) =>
      new Promise<string>((ok) => {
        const r = indexedDB.deleteDatabase(name);
        r.onsuccess = () => ok('deleted');
        r.onerror = () => ok('failed');
        setTimeout(() => ok('still open'), 10000);
      }),
    database(A),
  );
  if (cleared !== 'deleted') throw new Error(`the first player's saves could not be cleared: ${cleared}`);
  if (!(await saves(database(B)))?.length) throw new Error("clearing one player took the other's games");
  await outside('after clearing the first player');

  // An address the hub did not make: nothing is kept, the title says why, and the way out still works.
  await page.evaluate(() => document.querySelector('iframe')?.remove());
  const databases = () => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name ?? ''));
  const before = (await databases()).join();
  game = await launch('nobody', 'new=');
  await game.waitForSelector('.switch-panel >> text=This player could not be found', { timeout: 60000 });
  await left(await leave(game));
  if ((await databases()).join() !== before) throw new Error(`a game of nobody's opened ${(await databases()).join()}`);
  await outside("after a game of nobody's");
  return 'two hub players kept their games apart and left by switch';
}
